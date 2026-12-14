package ar.com.resortesnv.recordatorios

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

/** Suena la alarma programada. */
class AlarmaReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        val vencidas = Agenda.tomarVencidas(c)
        if (vencidas.isEmpty()) return
        val i = Intent(c, AlarmaService::class.java)
            .putExtra("ids", vencidas.map { it.id }.toTypedArray())
            .putExtra("titulos", vencidas.map { it.titulo }.toTypedArray())
            .putExtra("insistencia", vencidas.maxOf { it.avisos } > 0)
        ContextCompat.startForegroundService(c, i)
        // En un rato, traer de la web el próximo aviso real (respeta tu horario).
        Agenda.sincronizarEnSegundoPlano(c, 90)
    }
}

/** Al prender el celu o actualizar la app, vuelve a programar las alarmas. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        Agenda.programar(c)
        Agenda.programarSincronizacionPeriodica(c)
        Agenda.sincronizarEnSegundoPlano(c)
    }
}
