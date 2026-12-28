package expo.modules.googlepaybutton

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GooglePayButtonModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GooglePayButton")

    View(GooglePayButtonView::class) {
      Events("onButtonPress")

      Prop("allowedPaymentMethods") { view: GooglePayButtonView, json: String ->
        view.setAllowedPaymentMethods(json)
      }

      Prop("cornerRadius") { view: GooglePayButtonView, radius: Int ->
        view.setCornerRadiusDp(radius)
      }

      Prop("disabled") { view: GooglePayButtonView, disabled: Boolean ->
        view.setButtonDisabled(disabled)
      }
    }
  }
}
