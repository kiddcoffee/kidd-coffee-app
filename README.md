# Kidd Coffee ordering app

Order-ahead pickup for the three Kidd Coffee cafés (Vine Street, Great American Tower, Columbia Plaza), built on Kidd's own Square account.

- **app/**: the iPhone and Android app (Expo / React Native). The screens are Home (pick a café, rewards, your usual), Menu, Build your drink, Bag & pay, and Order status.
- **server/**: a small Node server that sits between the app and Square. It holds the Square access token, so the token never goes in the app.

## How it works

| Step | What happens |
|---|---|
| Menu | Pulled live from the Square catalog every 5 minutes. Each café shows only what Square says it carries. The server leaves out archived items, supplies, register shortcuts ("*" copies, 🐐 lists), alcohol, and refills. When an item has both a free and a priced copy of the same option list, it keeps the priced one, so flavors cost the same as at the register. |
| Pay | Square In-App Payments (card, Apple Pay, Google Pay) gives the app a one-time token. Card numbers never touch our server. |
| Order | The server creates a Square **pickup order** at that café, then charges it. The order shows up on that café's Square register like any other online order. |
| Ready | When the crew marks the order *In progress* or *Ready* on the register, the app's status screen updates (it checks every 10 seconds). |
| Rewards | Uses Kidd's existing **Square Loyalty** program (1 point per $2+ visit, 12 = free drink). Customers sign in with the phone number they give at the register, confirmed by a text code. Paid app orders earn the visit point. The free drink can be redeemed in the app, and if the card is declined the points go back. |
| Tax | Calculated by Square, the same as at the register. |

## Run it

```bash
# server
cd server && cp .env.example .env   # fill in values
npm install && npm test && npm run dev

# app (needs a development build because of the payments SDK)
cd app && npm install
npx eas-cli@latest build --profile development --platform ios   # or android
npx expo start --dev-client
```

Server tests (`npm test`) check the menu rules against a real snapshot of the Kidd catalog. They also run the full order flow (order → payment → loyalty point, declined card → points returned) against a fake Square.

## Going live checklist

1. **Square Developer app**: create it at developer.squareup.com and sign in as Kidd Coffee. You'll get an Application ID (goes in the app build) and access tokens (go only in the server's `.env`). Test with the Sandbox ones first.
2. **Server hosting**: Render, Railway, or Fly.io, about $7–20/mo. Set the `.env` values there.
3. **Twilio Verify** for the sign-in text codes. It's pay-as-you-go, and the server refuses to run against live Square without it. For App Store and Google Play review, also set `REVIEW_DEMO_PHONE` and `REVIEW_DEMO_CODE` on the server so reviewers can sign in on the existing app without an SMS. Leave either blank to disable that demo account.
4. **Apple Developer** ($99/yr): create the bundle ID `com.kiddcoffee.app` and Apple Pay merchant ID `merchant.com.kiddcoffee.app`, and upload Square's Apple Pay certificate (Square Dashboard › Apple Pay).
5. **Google Play** ($25 once): package `com.kiddcoffee.app`, and apply for Google Pay production access.
6. Build and submit with EAS: `eas build --profile production`, then `eas submit`.
7. Test on real phones at each café with Sandbox, then switch `SQUARE_ENVIRONMENT=production`.
