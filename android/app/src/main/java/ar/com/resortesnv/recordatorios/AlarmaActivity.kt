package ar.com.resortesnv.recordatorios

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/** Pantalla de alarma, encima de la pantalla de bloqueo. */
class AlarmaActivity : AppCompatActivity() {

    companion object {
        const val CERRAR = "ar.com.resortesnv.recordatorios.CERRAR_ALARMA"
    }

    private val cerrar = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) = finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            getSystemService(KeyguardManager::class.java)?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD,
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        ContextCompat.registerReceiver(this, cerrar, IntentFilter(CERRAR), ContextCompat.RECEIVER_NOT_EXPORTED)
        armar(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        armar(intent)
    }

    override fun onDestroy() {
        unregisterReceiver(cerrar)
        super.onDestroy()
    }

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun armar(intent: Intent) {
        val titulos = intent.getStringArrayExtra("titulos") ?: emptyArray()
        val ids = intent.getStringArrayExtra("ids") ?: emptyArray()
        val cian = Color.parseColor("#2FD9FF")
        val raiz = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#050810"))
            setPadding(dp(28), dp(48), dp(28), dp(48))
        }
        raiz.addView(TextView(this).apply {
            text = "⏰"
            textSize = 64f
            gravity = Gravity.CENTER
        })
        raiz.addView(TextView(this).apply {
            text = "RECORDATORIO"
            setTextColor(Color.parseColor("#6E93AD"))
            textSize = 14f
            letterSpacing = 0.2f
            gravity = Gravity.CENTER
            setPadding(0, dp(16), 0, dp(8))
        })
        raiz.addView(TextView(this).apply {
            text = titulos.joinToString("\n")
            setTextColor(Color.parseColor("#DFF6FF"))
            textSize = 28f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dp(40))
        })

        fun boton(texto: String, accion: String, fondo: Int, letra: Int) = Button(this).apply {
            text = texto
            isAllCaps = false
            textSize = 20f
            setTextColor(letra)
            background = GradientDrawable().apply {
                cornerRadius = dp(14).toFloat()
                setColor(fondo)
                setStroke(dp(2), cian)
            }
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(64)).apply {
                topMargin = dp(12)
            }
            setOnClickListener {
                startService(Intent(this@AlarmaActivity, AlarmaService::class.java).putExtra(AlarmaService.ACCION, accion).putExtra("ids", ids))
                finish()
            }
        }
        raiz.addView(boton("✅  Ya lo hice", "hecha", cian, Color.parseColor("#050810")))
        raiz.addView(boton("⏰  En 1 hora", "posponer", Color.TRANSPARENT, cian))
        raiz.addView(boton("🗑  Descartar", "descartar", Color.TRANSPARENT, Color.parseColor("#FF4D6D")))
        raiz.addView(boton("🔇  Silenciar", "silenciar", Color.TRANSPARENT, Color.parseColor("#6E93AD")))
        setContentView(raiz)
    }
}
