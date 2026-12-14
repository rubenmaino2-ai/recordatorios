package ar.com.resortesnv.recordatorios

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import kotlin.concurrent.thread

/** La app es la web de siempre dentro de un WebView, más las alarmas nativas. */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var reconocedor: SpeechRecognizer? = null
    private var parcial = ""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AlarmaService.canal(this)

        web = WebView(this)
        setContentView(web)
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            userAgentString = "$userAgentString RecordatoriosAndroid/${BuildConfigVersion.nombre(this@MainActivity)}"
        }
        web.addJavascriptInterface(Puente(), "NativoRecordatorios")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val url = req.url
                if (url.host == Uri.parse(Api.BASE).host) return false
                startActivity(Intent(Intent.ACTION_VIEW, url))
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                CookieManager.getInstance().flush()
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { request.grant(request.resources) }
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        web.loadUrl(savedInstanceState?.getString("url") ?: Api.BASE)
        pedirPermisos()
        Agenda.programarSincronizacionPeriodica(this)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.url?.let { outState.putString("url", it) }
    }

    override fun onResume() {
        super.onResume()
        thread { Agenda.sincronizar(applicationContext) }
    }

    override fun onDestroy() {
        reconocedor?.destroy()
        super.onDestroy()
    }

    private fun pedirPermisos() {
        val faltan = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            faltan += Manifest.permission.RECORD_AUDIO
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            faltan += Manifest.permission.POST_NOTIFICATIONS
        }
        if (faltan.isNotEmpty()) ActivityCompat.requestPermissions(this, faltan.toTypedArray(), 1)

        val prefs = getSharedPreferences("app", MODE_PRIVATE)
        // Alarmas exactas (Android 12+).
        if (Build.VERSION.SDK_INT >= 31 && !getSystemService(AlarmManager::class.java).canScheduleExactAlarms()) {
            AlertDialog.Builder(this)
                .setTitle("Permitir alarmas")
                .setMessage("Para que el recordatorio suene a la hora exacta, activá \"Alarmas y recordatorios\" para esta app.")
                .setPositiveButton("Abrir ajustes") { _, _ ->
                    startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
                }
                .setNegativeButton("Después", null)
                .show()
        } else if (!prefs.getBoolean("bateria_pedida", false)) {
            // Que el ahorro de batería no frene las alarmas (se pide una sola vez).
            val pm = getSystemService(PowerManager::class.java)
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                prefs.edit().putBoolean("bateria_pedida", true).apply()
                try {
                    @SuppressLint("BatteryLife")
                    val i = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))
                    startActivity(i)
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun aWeb(tipo: String, texto: String) {
        val json = JSONObject().put("tipo", tipo).put("texto", texto).toString()
        runOnUiThread { web.evaluateJavascript("window.__vozNativa && window.__vozNativa($json)", null) }
    }

    private fun escuchar() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), 1)
            aWeb("error", "Dale permiso de micrófono a la app y probá de nuevo.")
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            aWeb("error", "Este celu no tiene reconocimiento de voz. Usá Escribir.")
            return
        }
        reconocedor?.destroy()
        parcial = ""
        val r = SpeechRecognizer.createSpeechRecognizer(this)
        reconocedor = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onPartialResults(partialResults: Bundle?) {
                val t = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                if (t.isNotBlank()) {
                    parcial = t
                    aWeb("parcial", t)
                }
            }

            override fun onResults(results: Bundle?) {
                val t = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: parcial
                aWeb("final", t)
            }

            override fun onError(error: Int) {
                if (parcial.isNotBlank()) {
                    aWeb("final", parcial)
                    return
                }
                val msg = when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No escuché nada. Tocá el micrófono y hablá."
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Sin conexión para reconocer la voz."
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Dale permiso de micrófono a la app."
                    else -> "No pude escuchar (error $error). Probá de nuevo."
                }
                aWeb("error", msg)
            }
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-AR")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
        }
        r.startListening(i)
    }

    inner class Puente {
        @JavascriptInterface
        fun sincronizar() {
            thread { Agenda.sincronizar(applicationContext) }
        }

        @JavascriptInterface
        fun escuchar() {
            runOnUiThread { this@MainActivity.escuchar() }
        }

        @JavascriptInterface
        fun detener() {
            runOnUiThread { reconocedor?.stopListening() }
        }

        @JavascriptInterface
        fun version(): String = BuildConfigVersion.nombre(this@MainActivity)
    }
}

object BuildConfigVersion {
    fun nombre(c: android.content.Context): String = try {
        c.packageManager.getPackageInfo(c.packageName, 0).versionName ?: "?"
    } catch (_: Exception) {
        "?"
    }
}
