package expo.modules.googlepaybutton

import android.content.Context
import android.util.Log
import com.google.android.gms.wallet.button.ButtonConstants
import com.google.android.gms.wallet.button.ButtonOptions
import com.google.android.gms.wallet.button.PayButton
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class GooglePayButtonView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  // PayButton measures and lays out its own children, so this host uses Android layout.
  override val shouldUseAndroidLayout = true

  private val onButtonPress by EventDispatcher()
  private val payButton = PayButton(context)

  // Square In-App Payments SDK 1.7.0 accepts AMEX, DISCOVER, JCB, MASTERCARD, and VISA.
  // Tokenization is omitted here: PayButton only uses this JSON to draw the branded button.
  private var allowedPaymentMethods =
    """[{"type":"CARD","parameters":{"allowedAuthMethods":["PAN_ONLY","CRYPTOGRAM_3DS"],"allowedCardNetworks":["AMEX","DISCOVER","JCB","MASTERCARD","VISA"]}}]"""
  private var cornerRadiusDp = 14
  private var disabled = false

  init {
    orientation = VERTICAL
    payButton.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    addView(payButton)
    payButton.setOnClickListener {
      if (!disabled) onButtonPress(emptyMap<String, Any>())
    }
    initializeButton()
  }

  fun setAllowedPaymentMethods(json: String) {
    if (json == allowedPaymentMethods) return
    allowedPaymentMethods = json
    initializeButton()
  }

  fun setCornerRadiusDp(radius: Int) {
    if (radius == cornerRadiusDp) return
    cornerRadiusDp = radius
    initializeButton()
  }

  fun setButtonDisabled(value: Boolean) {
    disabled = value
    payButton.isEnabled = !value
    payButton.isClickable = !value
  }

  private fun initializeButton() {
    try {
      val radiusPx = (cornerRadiusDp * resources.displayMetrics.density).toInt()
      payButton.initialize(
        ButtonOptions.newBuilder()
          .setAllowedPaymentMethods(allowedPaymentMethods)
          .setButtonTheme(ButtonConstants.ButtonTheme.DARK)
          .setButtonType(ButtonConstants.ButtonType.PAY)
          .setCornerRadius(radiusPx)
          .build()
      )
      payButton.isEnabled = !disabled
      payButton.isClickable = !disabled
    } catch (e: Exception) {
      Log.w("GooglePayButton", "Unable to initialize Google Pay PayButton", e)
    }
  }
}
