package app.foodtracker.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * The app's language for native texts (i18n.js): core.js `language` sends the Spanish texts (es.js, keyed by the
 * English), or none in English. State, so everything drawn with [tr] follows a switch.
 */
object I18n {
    var strings by mutableStateOf<Map<String, String>>(emptyMap())
    /** What the homescreen's language button shows ("EN", "ES"). */
    var label by mutableStateOf("EN")
}

/** `text` in the app's language (the English when es.js lacks it), its "{name}"s filled from `vars` (i18n.js t). */
fun tr(text: String, vararg vars: Pair<String, Any?>): String {
    var s = I18n.strings[text] ?: text
    for ((k, v) in vars) s = s.replace("{$k}", v.toString())
    return s
}

/** `one` for 1, else `other` ("{n} foods"), translated, with `n` filled in (i18n.js plural). */
fun trPlural(n: Int, one: String, other: String, vararg vars: Pair<String, Any?>): String =
    tr(if (n == 1) one else other, "n" to n, *vars)
