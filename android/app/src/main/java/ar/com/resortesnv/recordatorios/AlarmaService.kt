package ar.com.resortesnv.recordatorios

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import org.json.JSONObject
import java.util.Locale
import kotlin.concurrent.thread

/**
 * La alarma: pantalla completa (aunque el celu esté bloqueado), tono de
 * alarma del sistema y la tarea leída en voz alta, en ciclo, hasta que se
 * toque "Ya lo hice", "En 1 hora", "Descartar" o "Silenciar" (o pasen 3 min).
 */
class AlarmaService : Service() {

    companion object {
        const val CANAL = "alarmas"
        const val NOTIF = 7
        const val ACCION = "accion"
        private const val DURACION_MAX = 3 * 60_000L

        fun canal(c: Context) {
            val nm = c.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CANAL) == null) {
                val ch = NotificationChannel(CANAL, "Alarmas de recordatorios", NotificationManager.IMPORTANCE_HIGH)
                ch.description = "Suena como despertador cuando llega la hora de un recordatorio"
                ch.setSound(null, null) // el sonido lo pone el servicio, en el volumen de alarma
                ch.enableVibration(false)
                ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                ch.setBypassDnd(true)
                nm.createNotificationChannel(ch)
            }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var reproductor: MediaPlayer? = null
    private var tts: TextToSpeech? = null
    private var ttsListo = false
    private var wake: PowerManager.WakeLock? = null
    private var ids: Array<String> = emptyArray()
    private var titulos: Array<String> = emptyArray()
    private var insistencia = false
    private var vuelta = 0
    private var activo = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val accion = intent?.getStringExtra(ACCION)
        if (accion != null) {
            resolver(accion, intent.getStringArrayExtra("ids"))
            return START_NOT_STICKY
        }
        ids = intent?.getStringArrayExtra("ids") ?: emptyArray()
        titulos = intent?.getStringArrayExtra("titulos") ?: emptyArray()
        insistencia = intent?.getBooleanExtra("insistencia", false) ?: false
        if (ids.isEmpty()) {
            stopSelf()
            return START_NOT_STICKY
        }

        canal(this)
        val notif = notificacion()
        ServiceCompat.startForeground(
            this, NOTIF, notif,
            if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0,
        )
        // Por las dudas, abrir la pantalla de alarma también directamente.
        try {
            startActivity(pantalla().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            Log.w("Alarma", "no pude abrir la pantalla", e)
        }
        empezar()
        return START_NOT_STICKY
    }

    private fun pantalla() = Intent(this, AlarmaActivity::class.java)
        .putExtra("ids", ids)
        .putExtra("titulos", titulos)
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)

    private fun accionPI(accion: String, codigo: Int) = PendingIntent.getService(
        this, codigo, Intent(this, AlarmaService::class.java).putExtra(ACCION, accion),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun notificacion(): Notification {
        val full = PendingIntent.getActivity(
            this, 10, pantalla(), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val titulo = if (titulos.size == 1) titulos[0] else "${titulos.size} recordatorios"
        return NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle(if (insistencia) "¿Ya lo hiciste? $titulo" else "⏰ $titulo")
            .setContentText(titulos.joinToString(" · "))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setFullScreenIntent(full, true)
            .setContentIntent(full)
            .setOngoing(true)
            .addAction(0, "Ya lo hice", accionPI("hecha", 11))
            .addAction(0, "En 1 hora", accionPI("posponer", 12))
            .addAction(0, "Silenciar", accionPI("silenciar", 13))
            .build()
    }

    private fun empezar() {
        if (activo) return
        activo = true
        wake = (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "recordatorios:alarma")
            .apply { acquire(DURACION_MAX + 10_000) }
        tts = TextToSpeech(this) { estado ->
            if (estado == TextToSpeech.SUCCESS) {
                val t = tts ?: return@TextToSpeech
                val r = t.setLanguage(Locale("es", "AR"))
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) t.setLanguage(Locale("es"))
                t.setAudioAttributes(atributos())
                t.setSpeechRate(0.95f)
                ttsListo = true
            }
        }
        vibrar()
        handler.postDelayed({ terminar(sinAccion = true) }, DURACION_MAX)
        ciclo()
    }

    private fun atributos() = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    /** Tono 5 segundos, después la voz, y vuelta a empezar. */
    private fun ciclo() {
        if (!activo) return
        sonarTono()
        handler.postDelayed({
            if (!activo) return@postDelayed
            pararTono()
            hablar { handler.postDelayed({ ciclo() }, 1_000) }
        }, 5_000)
    }

    private fun sonarTono() {
        try {
            if (reproductor == null) {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                reproductor = MediaPlayer().apply {
                    setAudioAttributes(atributos())
                    setDataSource(this@AlarmaService, uri)
                    isLooping = true
                    prepare()
                }
            }
            reproductor?.seekTo(0)
            reproductor?.start()
        } catch (e: Exception) {
            Log.w("Alarma", "tono", e)
        }
    }

    private fun pararTono() {
        try {
            reproductor?.pause()
        } catch (_: Exception) {
        }
    }

    private fun hablar(despues: () -> Unit) {
        val t = tts
        val primera = vuelta == 0 && !insistencia
        vuelta++
        val tareas = titulos.joinToString(". ")
        // Después de leer la tarea, la pregunta suena desde un audio grabado
        // con entonación de pregunta (res/raw/pregunta.mp3, se genera al
        // compilar): la voz del celu no sube el tono al final con los "¿?".
        val alTerminar = { if (primera) handler.post(despues) else handler.post { preguntar(despues) } }
        if (t == null || !ttsListo) {
            alTerminar()
            return
        }
        val id = "t$vuelta"
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) { if (utteranceId == id) alTerminar() }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) { if (utteranceId == id) alTerminar() }
        })
        t.setPitch(1.0f)
        t.setSpeechRate(0.95f)
        t.speak(if (primera) "Recordatorio: $tareas." else "$tareas.", TextToSpeech.QUEUE_FLUSH, Bundle(), id)
    }

    private fun preguntar(despues: () -> Unit) {
        if (!activo) return
        try {
            val mp = MediaPlayer()
            val afd = resources.openRawResourceFd(R.raw.pregunta)
            mp.setAudioAttributes(atributos())
            mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
            afd.close()
            mp.setOnCompletionListener { it.release(); handler.post(despues) }
            mp.setOnErrorListener { m, _, _ -> m.release(); handler.post(despues); true }
            mp.prepare()
            handler.postDelayed({ if (activo) mp.start() else { mp.release() } }, 250)
        } catch (e: Exception) {
            Log.w("Alarma", "pregunta", e)
            despues()
        }
    }

    private fun vibrar() {
        val v = getSystemService(Vibrator::class.java) ?: return
        val patron = longArrayOf(0, 700, 400, 700, 400, 700, 1500)
        v.vibrate(VibrationEffect.createWaveform(patron, 0), atributos())
    }

    private fun resolver(accion: String, idsPedidos: Array<String>?) {
        val idsActuales = (if (ids.isNotEmpty()) ids else idsPedidos ?: emptyArray()).toList()
        terminar(sinAccion = false)
        if (accion == "silenciar" || idsActuales.isEmpty()) return
        val app = applicationContext
        thread {
            for (id in idsActuales) {
                try {
                    val r = Api.post("/api/accion", JSONObject().put("id", id).put("accion", accion))
                    Log.i("Alarma", "accion $accion $id -> ${r.codigo}")
                } catch (e: Exception) {
                    Log.w("Alarma", "accion", e)
                }
                Agenda.quitarLocal(app, id, if (accion == "posponer") 60 else null)
            }
            Agenda.sincronizar(app)
        }
    }

    private fun terminar(sinAccion: Boolean) {
        activo = false
        handler.removeCallbacksAndMessages(null)
        try {
            reproductor?.stop()
            reproductor?.release()
        } catch (_: Exception) {
        }
        reproductor = null
        tts?.stop()
        tts?.shutdown()
        tts = null
        getSystemService(Vibrator::class.java)?.cancel()
        wake?.let { if (it.isHeld) it.release() }
        wake = null
        sendBroadcast(Intent(AlarmaActivity.CERRAR).setPackage(packageName))
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
        if (sinAccion) Log.i("Alarma", "terminó sola")
    }

    override fun onDestroy() {
        if (activo) terminar(sinAccion = true)
        super.onDestroy()
    }
}
