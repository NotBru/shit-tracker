package app.foodtracker.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.foodtracker.ConsumptionInfoView
import app.foodtracker.Core
import app.foodtracker.js

// A consumption's info screen, native: a port of app/src/screens/ConsumptionInfo.jsx (data: core.js consumptionInfo).
// 🖨 opens its food's nutrition label at the amount eaten (LabelSheet.kt); ✎ opens the usual editor sheet over it;
// deleting it there goes back.

@Composable
fun ConsumptionInfoScreen(id: String, route: String, view: ConsumptionInfoView?, core: Core) {
    // The editor's opening args; back from "+ register food", as it was.
    var editing by remember { mutableStateOf(ConsumptionStash.take(route)) }
    var printing by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        if (view != null && !view.found) {
            ScreenFrame(tr("Consumption"), onBack = core::back) { Muted(tr("Consumption not found (deleted?)."), size = 16.sp) }
            return@Box
        }
        ScreenFrame(view?.title ?: "", view?.subtitle, onBack = core::back, gap = 6.dp, side = 88.dp, right = {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (view?.itemId != null) PrinterButton { printing = true }
                RoundIconButton(tr("Edit"), { editing = js("id" to id) }) { Text("✎", color = C.text, fontSize = 20.sp) }
            }
        }) {
            if (view == null) return@ScreenFrame
            InfoList(view.list, core::go)
            view.macros?.let { InfoCard { MacroText(it, 14.sp) } }
            Gap(12.dp)
            if (view.failed) Text(tr("Some of it can't be computed (missing food or unit conversion)."), color = C.warn, fontSize = 13.sp)
            H3(tr("Energy by macro"))
            view.energy?.let { EnergyChart(it) }
            H3(tr("Nutrients"))
            view.table?.let { NutrientTable(it) }
        }
        view?.itemId?.let { item -> if (printing) LabelSheet(core, item, id, "", "") { printing = false } }
        editing?.let { open -> ConsumptionEditorSheet(core, route, open, onClose = { editing = null }, onDeleted = { editing = null; core.back() }) }
    }
}
