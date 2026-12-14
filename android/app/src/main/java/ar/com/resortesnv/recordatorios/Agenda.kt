package ar.com.resortesnv.recordatorios

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.time.OffsetDateTime
import java.util.concurrent.TimeUnit

data class Tarea(val id: String, val titulo: String, val proximoAviso: Long, val avisos: Int)

/**
 * Copia local de los recordatorios pendientes y programación de la alarma.
 * La fuente de verdad es la web (/api/agenda); acá solo se guarda lo último
 * que se leyó, para que la alarma suene aunque no haya internet.
 */
object Agenda {
    private const val TAG = "Agenda"
    private const val PREFS = "agenda"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun tareas(c: Context): List<Tarea> {
        val arr = JSONArray(prefs(c).getString("tareas", "[]"))
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Tarea(o.getString("id"), o.getString("titulo"), o.getLong("proximo"), o.optInt("avisos"))
        }
    }

    fun insistirMin(c: Context) = prefs(c).getInt("insistir", 30)

    private fun guardar(c: Context, tareas: List<Tarea>) {
        val arr = JSONArray()
        tareas.forEach {
            arr.put(JSONObject().put("id", it.id).put("titulo", it.titulo).put("proximo", it.proximoAviso).put("avisos", it.avisos))
        }
        prefs(c).edit().putString("tareas", arr.toString()).apply()
    }

    /** Lee la agenda de la web. Devuelve false si no hay sesión o internet. */
    fun sincronizar(c: Context): Boolean {
        return try {
            val r = Api.get("/api/agenda")
            if (!r.ok) {
                Log.w(TAG, "agenda ${r.codigo}")
                programar(c)
                return false
            }
            val json = JSONObject(r.cuerpo)
            val arr = json.getJSONArray("tareas")
            val lista = (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Tarea(
                    o.getString("id"),
                    o.getString("titulo"),
                    OffsetDateTime.parse(o.getString("proximo_aviso_at").replace(" ", "T")).toInstant().toEpochMilli(),
                    o.optInt("avisos_enviados"),
                )
            }
            json.optJSONObject("preferencias")?.let {
                prefs(c).edit().putInt("insistir", it.optInt("insistir_cada_min", 30)).apply()
            }
            guardar(c, lista)
            programar(c)
            true
        } catch (e: Exception) {
            Log.w(TAG, "sincronizar", e)
            programar(c)
            false
        }
    }

    /** Programa UNA alarma exacta para el próximo aviso (la más cercana). */
    fun programar(c: Context) {
        val am = c.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(
            c, 1, Intent(c, AlarmaReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val proxima = tareas(c).minOfOrNull { it.proximoAviso }
        if (proxima == null) {
            am.cancel(intent)
            return
        }
        val cuando = maxOf(proxima, System.currentTimeMillis() + 3_000)
        val abrir = PendingIntent.getActivity(
            c, 2, Intent(c, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, intent)
            } else {
                // setAlarmClock: la más confiable; Android la trata como un despertador.
                am.setAlarmClock(AlarmManager.AlarmClockInfo(cuando, abrir), intent)
            }
        } catch (e: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, intent)
        }
        Log.i(TAG, "alarma programada para $cuando")
    }

    /** Las que ya tienen que sonar. Las corre localmente al próximo aviso (por si no hay internet). */
    fun tomarVencidas(c: Context): List<Tarea> {
        val ahora = System.currentTimeMillis()
        val todas = tareas(c)
        val vencidas = todas.filter { it.proximoAviso <= ahora + 30_000 }
        if (vencidas.isNotEmpty()) {
            val siguiente = ahora + insistirMin(c) * 60_000L
            guardar(c, todas.map { t -> if (vencidas.any { it.id == t.id }) t.copy(proximoAviso = siguiente, avisos = t.avisos + 1) else t })
        }
        programar(c)
        return vencidas
    }

    /** Saca una tarea de la copia local (hecha, descartada o pospuesta). */
    fun quitarLocal(c: Context, id: String, posponerMin: Int? = null) {
        val todas = tareas(c)
        val nuevas = if (posponerMin != null) {
            todas.map { if (it.id == id) it.copy(proximoAviso = System.currentTimeMillis() + posponerMin * 60_000L) else it }
        } else todas.filter { it.id != id }
        guardar(c, nuevas)
        programar(c)
    }

    fun sincronizarEnSegundoPlano(c: Context, demoraSeg: Long = 0) {
        val req = OneTimeWorkRequestBuilder<Sincronizador>().setInitialDelay(demoraSeg, TimeUnit.SECONDS).build()
        WorkManager.getInstance(c).enqueueUniqueWork("sync-ya", ExistingWorkPolicy.REPLACE, req)
    }

    fun programarSincronizacionPeriodica(c: Context) {
        val req = PeriodicWorkRequestBuilder<Sincronizador>(15, TimeUnit.MINUTES).build()
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("sync", ExistingPeriodicWorkPolicy.KEEP, req)
    }
}

class Sincronizador(c: Context, p: WorkerParameters) : Worker(c, p) {
    override fun doWork(): Result {
        Agenda.sincronizar(applicationContext)
        return Result.success()
    }
}
