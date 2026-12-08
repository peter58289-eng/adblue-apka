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
   (po każdej zmianie reguł w repozytorium trzeba je ponownie **Publish** w konsoli — m.in. żeby działała kropka „ostatnio używał”)

## 5. Pierwsze logowanie (Ty jako admin)

1. Uruchom apkę (`npx expo start`)
2. Zaloguj się: **imię i nazwisko** + e-mail admina (link z maila; możesz też wkleić link w apce)
3. W **Menu → Dostęp do aplikacji** zatwierdzaj oczekujących albo dodawaj kierowców z góry
4. Dopiero potem wypuszczaj update kierowcom

## 6. Jak loguje się kierowca

1. Wpisuje **imię i nazwisko** + e-mail → **Wyślij link logowania**
2. Otwiera maila → klika link **albo** kopiuje link i wkleja w apce
3. Po pierwszym logowaniu konto jest **Oczekujące** → ekran „Oczekiwanie na dostęp”
4. Admin zatwierdza w Menu → Dostęp do aplikacji
5. Kierowca klika **Sprawdź ponownie** (albo loguje się ponownie) → wchodzi do aplikacji
6. Jeśli konto jest **Wyłączone** → ekran „Brak dostępu”

## 7. Storage (APK w aplikacji do wysyłki)

1. Build → **Storage** → Get started → tryb produkcyjny
2. Rules → wklej `storage.rules` z repozytorium → **Publish**
3. W apce (admin): **Dostęp do aplikacji → Wgraj najnowszy APK do aplikacji**
4. Potem **Wyślij aplikację (APK)** działa jednym kliknięciem (WhatsApp / e-mail / Messenger)

## Uwagi

- Stare instalacje **bez update** działają jak wcześniej (bez logowania).
- Po update każdy musi się zalogować.
- Wyłączenie na liście admina odcina dostęp przy następnym sprawdzeniu / restarcie sesji.
