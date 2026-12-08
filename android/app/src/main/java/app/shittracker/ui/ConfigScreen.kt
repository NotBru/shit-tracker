package app.shittracker.ui

import android.app.TimePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import app.shittracker.ConfigView
import app.shittracker.Core
import app.shittracker.SaveReply
import app.shittracker.SelectOption
import app.shittracker.bool
import app.shittracker.get
import app.shittracker.str
import app.shittracker.with
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

// Config, native: a port of app/src/screens/Config.jsx (data: core.js config; saving: app/src/forms.js). The form is
// the web app's (forms.js configForm), edited by key. In blocks, as the web's.

private val STYLES get() = listOf(SelectOption("gauges", tr("Gauges")), SelectOption("bars", tr("Bars")))

/** Config.jsx's blocks (`.config-block`): a panel with its name small and uppercase on top. */
@Composable
private fun Block(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(C.panel).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title.uppercase(), color = C.muted, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.06.em)
        content()
    }
}

@Composable
fun ConfigScreen(core: Core) {
    val start by produceState<ConfigView?>(null) { value = runCatching { core.get(ConfigView.serializer(), "config") }.getOrNull() }
    ScreenFrame(tr("Config"), onBack = core::back, gap = 14.dp) {
        val s = start ?: return@ScreenFrame
        var form by remember(s) { mutableStateOf(s.form) }
        var ask by remember { mutableStateOf<Asking?>(null) }
        val scope = rememberCoroutineScope()
        val context = LocalContext.current
        fun set(key: String, v: Any?) { form = form.with(key, v) }
        fun save() = scope.launch {
            val r = runCatching { core.get(SaveReply.serializer(), "saveConfig", form) }.getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
            if (r.alert != null) ask = Asking(r.alert) else core.back()
        }
        @Composable
        fun Switch(key: String, title: String, about: String) = SwitchItem(title, about, form.bool(key)) { set(key, it) }
        Block(tr("General")) {
            Field(tr("Encrypted backup to the server")) {
                Row { PillButton(tr("Backup"), { core.go("/backup") }, bg = C.panel2, fg = C.text) }
            }
            Field(tr("Day starts at (meals before this count for the previous day)")) {
                val t = form.str("dayStart")
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PillButton(t.ifEmpty { "--:--" }, {
                        val (h, m) = t.split(':').let { (it.getOrNull(0)?.toIntOrNull() ?: 4) to (it.getOrNull(1)?.toIntOrNull() ?: 0) }
                        TimePickerDialog(context, { _, hh, mm -> set("dayStart", "%02d:%02d".format(hh, mm)) }, h, m, true).show()
                    }, bg = C.panel2, fg = C.text)
                }
            }
            Field(tr("Error intervals hold (% of the probability)")) {
                TextBox(form.str("coverage"), { set("coverage", it) }, placeholder = s.placeholders["coverage"], decimal = true, bg = C.panel2)
            }
            SwitchPanel(C.panel2) {
                Switch("showVersion", tr("App version"), tr("When this version of the app was built (YYYYMMDDHHmm, local time), beside the backup icon on the homescreen."))
            }
        }
        Block(tr("Dashboard")) {
            Field(tr("Style")) {
                SelectBox(STYLES.firstOrNull { it.value == form.str("dashboard") }?.label ?: "", STYLES, form.str("dashboard"), { set("dashboard", it) }, searchable = false, bg = C.panel2)
            }
            Field(tr("7-day calorie correction: each bound moves at most (kcal)")) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Field(tr("Min"), Modifier.weight(1f)) { TextBox(form.str("capMin"), { set("capMin", it) }, placeholder = s.placeholders["capMin"], decimal = true, bg = C.panel2) }
                    Field(tr("Max"), Modifier.weight(1f)) { TextBox(form.str("capMax"), { set("capMax", it) }, placeholder = s.placeholders["capMax"], decimal = true, bg = C.panel2, onDone = { save() }) }
                }
            }
            SwitchPanel(C.panel2) {
                Switch("pie", tr("Energy chart"), tr("Calories, protein, fat and carbs in one chart, as the dashboard's first tile."))
                Switch("pieSquare", tr("Energy chart: square"), tr("Calories up the side, the macros' shares across. Off: round, a pie."))
                Switch("onlyTargets", tr("Only nutrients with a target"), tr("Off: calories, protein, fat and carbs are always shown, with or without a target."))
                Switch("adjGhost", tr("Ghost of the uncapped calorie bar"), tr("Where the bar would be with no correction caps, drawn faintly over the capped one."))
            }
        }
        Block(tr("Food database")) {
            Field(tr("Reference databases (their generic foods are listed with yours)")) {
                SwitchPanel(C.panel2) { for (r in s.references) SwitchItem(r.name, r.about, form.bool(r.key)) { set(r.key, it) } }
            }
            SwitchPanel(C.panel2) { Switch("searchKcal", tr("Calories in food searches"), tr("Each food's kcal per 100 g (or 100 ml) beside its name.")) }
        }
        Block(tr("Exercise database")) {
            Field(tr("Reference databases (their exercises are listed with yours)")) {
                SwitchPanel(C.panel2) { for (r in s.exerciseDbs) SwitchItem(r.name, r.about, form.bool(r.key)) { set(r.key, it) } }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { PillButton(tr("Save"), { save() }) }
        ask?.Show { ask = null }
    }
}
