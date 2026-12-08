# Konfiguracja Firebase — logowanie AdBlue

Aplikacja używa **logowania linkiem e-mail (bez hasła)** oraz listy dostępu w Firestore (imię i nazwisko + e-mail).

Admin: `peter58289@gmail.com` (plik `config/auth.ts` oraz `app.json → extra.adminEmail`).

## 1. Nowy projekt Firebase

1. Wejdź na https://console.firebase.google.com/
2. **Add project** → np. `adblue-apka`
3. Wyłącz Google Analytics (opcjonalnie) → Create

## 2. Aplikacja Web (konfiguracja SDK)

1. Project settings → **Your apps** → Web (`</>`)
2. Nazwa: `adblue-apka`
3. Skopiuj obiekt `firebaseConfig` i wklej wartości do `app.json`:

```json
"extra": {
  "firebase": {
    "apiKey": "...",
    "authDomain": "...",
    "projectId": "...",
    "storageBucket": "...",
    "messagingSenderId": "...",
    "appId": "..."
  }
}
```

## 3. Authentication

1. Build → **Authentication** → Get started
2. Sign-in method → **Email/Password** → Enable
3. Włącz też **Email link (passwordless sign-in)** → Save
4. Settings → Authorized domains — zostaw domyślne (`project.firebaseapp.com`)

## 4. Firestore

1. Build → **Firestore Database** → Create database
2. Tryb: **production**
3. Rules → wklej zawartość pliku `firestore.rules` z tego repozytorium → Publish

## 5. Pierwsze logowanie (Ty jako admin)

1. Uruchom apkę (`npx expo start`)
2. Zaloguj się e-mailem admina (link z maila; możesz też wkleić link w apce)
3. W **Menu → Dostęp do aplikacji** dodawaj kierowców: imię i nazwisko + e-mail
4. Dopiero potem wypuszczaj update kierowcom

## 6. Jak loguje się kierowca

1. Wpisuje e-mail → **Wyślij link logowania**
2. Otwiera maila → klika link **albo** kopiuje link i wkleja w apce
3. Jeśli e-mail jest na liście i status **Aktywny** → wchodzi do aplikacji
4. Jeśli nie ma dostępu / jest wyłączony → ekran „Brak dostępu”

## Uwagi

- Stare instalacje **bez update** działają jak wcześniej (bez logowania).
- Po update każdy musi się zalogować.
- Wyłączenie na liście admina odcina dostęp przy następnym sprawdzeniu / restarcie sesji.
