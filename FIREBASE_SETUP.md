# Firebase setup (customer mobile number and push notifications)

Customers sign in with their email (Continue with Google, or a code emailed to them). That needs no Firebase.

Kaapy uses Firebase for two things on the **customer** side:

- **Mobile number check.** After signing in, the customer adds their mobile number, and Firebase sends and checks a one-time SMS code. Google sends it, not the phone, so the app needs no SMS permission. Khatas are found by that verified number.
- **Push notifications (FCM).** The server sends a push whenever a shop adds an entry to a customer's khata.

Until the steps below are done, the app and the server run normally with both features off:

- The shop app works exactly as before.
- Customers can sign in, but the "Add mobile number" screen says "Adding a mobile number isn't available yet", so they see no khatas.
- Customers with an email saved by the shop still get emails.

## 1. Create the Firebase project

1. Go to https://console.firebase.google.com and click **Add project**. Google Analytics is optional.
2. Switch the project to the **Blaze (pay as you go)** plan. Phone authentication needs it to send SMS to real numbers. India SMS is billed per verification; see Firebase pricing.

## 2. Add the Android app

1. In **Project settings → General → Your apps**, click **Add app → Android**.
2. **Android package name:** `com.kaapyapp`. This must match `applicationId` in `android/app/build.gradle`.
3. Add the **SHA-1** and **SHA-256** fingerprints of every key that signs the app. Phone sign-in uses them (Play Integrity / reCAPTCHA).
   - **Debug key:** run `cd android && ./gradlew signingReport` and use the `debug` variant values.
   - **Release / upload key:** run the same command with your release keystore configured, or `keytool -list -v -keystore <your.keystore>`.
   - **Google Play App Signing:** also add the **App signing key** SHA-1/SHA-256 from Play Console → *Test and release → App integrity*.
4. Download **`google-services.json`** and put it at **`kaapyapp/android/app/google-services.json`**.

`android/app/build.gradle` applies the Google Services plugin only when that file exists. Rebuild the app after adding it (`npm run android`); a Metro reload is not enough.

## 3. Turn on phone authentication

1. **Build → Authentication → Get started**.
2. In **Sign-in method**, enable **Phone**.
3. Optional, for testing without SMS: add test numbers under **Phone numbers for testing** (for example `+91 98765 43210` with code `123456`).
4. **Authentication → Settings → SMS region policy:** allow **India** only. This avoids SMS fraud to other regions.

## 4. Cloud Messaging

FCM is on by default for new projects. In **Project settings → Cloud Messaging**, check that **Firebase Cloud Messaging API (V1)** is *Enabled*.

On Android 13+, the app asks the customer for permission to show notifications after they sign in. Pushes arrive on the "Khata updates" channel.

## 5. Give the server a service account

1. **Project settings → Service accounts → Generate new private key.** This downloads a JSON file. Keep it secret: never commit it, and never put it in the app.
2. Set it on the backend (`kaapy/`, see `.env.example`), in one of two ways:
   - `FIREBASE_SERVICE_ACCOUNT=<the whole JSON, raw or base64-encoded>`
   - or the three fields: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (the key on one line with `\n`).
3. Restart the server. If the credentials are missing or invalid, the server logs `Firebase is not configured` and keeps running with the mobile-number check (HTTP 503 `phone_verification_unavailable`) and push turned off.

## 6. Check it works

1. Install the rebuilt app. Tap **Create account**, choose **I'm a customer**, and sign up with Google or with email and password (confirm the emailed code).
2. Tap **Add mobile number** and enter a number that a shop has saved as a customer, then the SMS code. On **Khatas**, the shop's khata and balance should appear.
3. On another phone, signed in as that shop, add an entry for that customer. The customer gets a push, and the entry appears under **Updates**. In the shop's ledger, the entry shows **Sent to Kaapy app**.

## iOS (not set up yet)

iOS needs more setup before customer sign-in and push work there:

- Add an iOS app in Firebase and put `GoogleService-Info.plist` in Xcode.
- Upload an APNs key (Project settings → Cloud Messaging).
- Turn on the Push Notifications and Background Modes (remote notifications) capabilities.
- Add the reversed client ID URL scheme for phone-auth reCAPTCHA.
- Google sign-in on iOS needs `GOOGLE_IOS_CLIENT_ID` and its URL scheme (the same as for shop sign-in).
- Run `pod install`.
