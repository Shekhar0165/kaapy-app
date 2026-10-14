# Kaapy languages

All app text lives in `src/i18n/locales/<code>.json`. English (`en.json`) is the
source of truth; every other file has exactly the same keys. Customer SMS and
email templates live on the server in `kaapy/src/transaction/notification-templates.ts`.

## Status

| Code | Language | Script | Status |
|------|----------|--------|--------|
| en | English | Latin | source |
| hi | हिन्दी Hindi | Devanagari | ai-draft |
| mr | मराठी Marathi | Devanagari | ai-draft |
| gu | ગુજરાતી Gujarati | Gujarati | ai-draft |
| bn | বাংলা Bengali | Bengali | ai-draft |
| ta | தமிழ் Tamil | Tamil | ai-draft |
| te | తెలుగు Telugu | Telugu | ai-draft |
| kn | ಕನ್ನಡ Kannada | Kannada | ai-draft |
| ml | മലയാളം Malayalam | Malayalam | ai-draft |
| pa | ਪੰਜਾਬੀ Punjabi | Gurmukhi | ai-draft |
| or | ଓଡ଼ିଆ Odia | Odia | ai-draft |
| as | অসমীয়া Assamese | Bengali-Assamese | ai-draft |

The status of each file is also recorded in `src/i18n/meta.json`. Change
`ai-draft` to `reviewed` (and fill `reviewedBy`) only after a native speaker has
checked the file.

**Tier 2 (not shown anywhere yet, no files):** ur Urdu (needs right-to-left
layout work), ne Nepali, kok Konkani, mai Maithili, sa Sanskrit, sd Sindhi,
sat Santali (Ol Chiki), doi Dogri, ks Kashmiri, brx Bodo, mni Manipuri (Meitei
Mayek). They are listed in `src/i18n/languages.ts` with `enabled: false`.

## Translation rules

- Write the way a small shopkeeper talks, not formal or bookish language. Do not
  translate word for word.
- Keep these in Latin letters: Kaapy, SMS, SIM, OTP, UPI, PIN, email, Google.
  Shopkeepers really say them that way.
- Keep placeholders exactly as they are: `{{name}}`, `{{amount}}`, `{{count}}`,
  and tags like `<bold>…</bold>`. You may move them inside the sentence.
- Translate whole sentences. Never build a sentence from pieces.
- Plurals use i18next keys (`_one`, `_other`). All 12 languages use only these two forms.
- Amounts are written by the app (₹1,20,000, always digits 0-9). Never write
  numbers in Indian-script digits.
- Use the glossary below the same way everywhere.

## Glossary

| English | hi | mr | gu | bn | ta | te | kn | ml | pa | or | as |
|---|---|---|---|---|---|---|---|---|---|---|---|
| You gave | आपने दिए | तुम्ही दिले | તમે આપ્યા | আপনি দিলেন | நீங்கள் கொடுத்தது | మీరు ఇచ్చారు | ನೀವು ಕೊಟ್ಟಿದ್ದು | നിങ്ങൾ കൊടുത്തത് | ਤੁਸੀਂ ਦਿੱਤੇ | ଆପଣ ଦେଲେ | আপুনি দিলে |
| You got | आपको मिले | तुम्हाला मिळाले | તમને મળ્યા | আপনি পেলেন | நீங்கள் வாங்கியது | మీకు వచ్చింది | ನಿಮಗೆ ಬಂದಿದ್ದು | നിങ്ങൾക്ക് കിട്ടിയത് | ਤੁਹਾਨੂੰ ਮਿਲੇ | ଆପଣ ପାଇଲେ | আপুনি পালে |
| Due | बाकी | बाकी | બાકી | বাকি | பாக்கி | బాకీ | ಬಾಕಿ | ബാക്കി | ਬਾਕੀ | ବାକି | বাকী |
| Advance | एडवांस | ॲडव्हान्स | એડવાન્સ | অ্যাডভান্স | அட்வான்ஸ் | అడ్వాన్స్ | ಅಡ್ವಾನ್ಸ್ | അഡ്വാൻസ് | ਐਡਵਾਂਸ | ଆଡଭାନ୍ସ | এডভান্স |
| Settled | चुकता | चुकते | ચૂકતે | মিটে গেছে | தீர்ந்தது | తీరింది | ಚುಕ್ತಾ | തീർന്നു | ਚੁਕਤਾ | ସଫା | পৰিশোধ |
| Balance | बैलेंस | बॅलन्स | બેલેન્સ | ব্যালেন্স | பேலன்ஸ் | బ్యాలెన్స్ | ಬ್ಯಾಲೆನ್ಸ್ | ബാലൻസ് | ਬੈਲੈਂਸ | ବାଲାନ୍ସ | বেলেঞ্চ |
| Customer | ग्राहक | ग्राहक | ગ્રાહક | খদ্দের | வாடிக்கையாளர் | కస్టమర్ | ಗ್ರಾಹಕ | കസ്റ്റമർ | ਗਾਹਕ | ଗ୍ରାହକ | গ্ৰাহক |
| Entry | एंट्री | नोंद | એન્ટ્રી | এন্ট্রি | பதிவு | ఎంట్రీ | ಎಂಟ್ರಿ | എൻട്രി | ਐਂਟਰੀ | ଏଣ୍ଟ୍ରି | এণ্ট্ৰি |
| Shop | दुकान | दुकान | દુકાન | দোকান | கடை | షాపు | ಅಂಗಡಿ | കട | ਦੁਕਾਨ | ଦୋକାନ | দোকান |
| Ledger (khata) | खाता | खाते | ખાતું | খাতা | கணக்கு | ఖాతా | ಖಾತೆ | കണക്ക് | ਖਾਤਾ | ଖାତା | খাতা |

## What a native speaker must review first

1. **Money terms**: You gave / You got, Due, Advance, Settled, Balance, and the
   Home and Balance totals (`home.*`, `balance.*`, `ledger.*`, `entry.*`).
2. **Customer SMS and email templates** on the server
   (`kaapy/src/transaction/notification-templates.ts`): wording, length (keep
   them short; Unicode SMS cost 2 to 3 parts), and the email subject.
3. **Permission explanations** (`permissions.*`, `settings.permissions.*`,
   `contacts.disclosure*`, `sms.ask*`): they must stay accurate and must match
   what the app really does.
4. **Error messages** (`errors.*`, `verify.*`, `signup.*`, `login.*`,
   `location.errors.*`).

## Checks

- `npm run i18n:check` fails when an enabled locale is missing a key, has an
  extra key, has an empty value, or has different placeholders than English.
  The same check runs in the Jest suite (`__tests__/i18n.test.ts`).
- Screens to check by eye in Hindi, Tamil and Malayalam: see
  `docs/i18n-screenshot-checklist.md`.
