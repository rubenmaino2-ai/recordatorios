package ar.com.resortesnv.recordatorios

import android.webkit.CookieManager
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Llamadas a la web con la misma sesión (cookies) del WebView. */
object Api {
    const val BASE = "https://recordatorios.resortesnv.com.ar"

    class Respuesta(val codigo: Int, val cuerpo: String) {
        val ok get() = codigo in 200..299
    }

    fun get(ruta: String): Respuesta = pedir("GET", ruta, null)

    fun post(ruta: String, json: JSONObject): Respuesta = pedir("POST", ruta, json.toString())

    private fun pedir(metodo: String, ruta: String, cuerpo: String?): Respuesta {
        val cookies = CookieManager.getInstance()
        val con = URL(BASE + ruta).openConnection() as HttpURLConnection
        try {
            con.requestMethod = metodo
            con.connectTimeout = 15_000
            con.readTimeout = 20_000
            con.instanceFollowRedirects = false
            cookies.getCookie(BASE)?.let { con.setRequestProperty("Cookie", it) }
            con.setRequestProperty("Accept", "application/json")
            if (cuerpo != null) {
                con.doOutput = true
                con.setRequestProperty("Content-Type", "application/json")
                con.outputStream.use { it.write(cuerpo.toByteArray()) }
            }
            val codigo = con.responseCode
            // Si el servidor renovó la sesión, guardar las cookies nuevas.
            con.headerFields["Set-Cookie"]?.forEach { cookies.setCookie(BASE, it) }
            con.headerFields["set-cookie"]?.forEach { cookies.setCookie(BASE, it) }
            cookies.flush()
            val flujo = if (codigo >= 400) con.errorStream else con.inputStream
            val texto = flujo?.bufferedReader()?.use { it.readText() } ?: ""
            return Respuesta(codigo, texto)
        } finally {
            con.disconnect()
        }
    }
}
