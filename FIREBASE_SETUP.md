# Konfiguracja Firebase — logowanie AdBlue

Aplikacja używa **logowania e-mail + hasło** oraz listy dostępu w Firestore (imię i nazwisko + e-mail). Status dostępu jest **nasłuchiwany na żywo** — wyłączenie konta odcina dostęp od razu.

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
2. Sign-in method → **Email/Password** → Enable → Save  
   (wystarczy zwykłe Email/Password; **Email link** nie jest już potrzebne)
3. Settings → Authorized domains — zostaw domyślne

## 4. Firestore

1. Build → **Firestore Database** → Create database
2. Tryb: **production**
3. Rules → wklej zawartość pliku `firestore.rules` z tego repozytorium → Publish  
   (po każdej zmianie reguł w repozytorium trzeba je ponownie **Publish** w konsoli)

## 5. Pierwsze logowanie (Ty jako admin)

1. Uruchom apkę
2. **Rejestracja** albo **Logowanie**: imię i nazwisko (przy rejestracji) + e-mail admina + hasło
3. W **Menu → Dostęp do aplikacji** zatwierdzaj oczekujących albo dodawaj kierowców z góry
4. Dopiero potem wypuszczaj update kierowcom

## 6. Jak loguje się kierowca

1. Instaluje APK (wysyłasz osobno mailem / komunikatorem)
2. **Rejestracja**: imię i nazwisko + e-mail + hasło → konto **Oczekujące**
3. Admin zatwierdza w Menu → Dostęp do aplikacji → kierowca wchodzi automatycznie
4. Kolejne wejścia: tylko e-mail + hasło
5. „Nie pamiętam hasła” → mail z resetem
6. Jeśli konto jest **Wyłączone** → od razu ekran „Brak dostępu” (na żywo)

## 7. Rozsyłanie APK

APK wysyłasz **osobno** (e-mail / WhatsApp / Messenger). W aplikacji admin tylko dodaje dostęp i zarządza listą użytkowników.

## Uwagi

- Na planie Spark limit **5 maili/dzień** dotyczył tylko starego logowania linkiem — przy haśle nie obowiązuje.
- Reset hasła: ok. 150 maili/dzień na Spark.
- Wyłączenie na liście admina odcina dostęp **natychmiast** (nasłuch Firestore).

## Wersja aplikacji

Aktualna linia logowania hasłem: **1.2.0** (EAS `versionCode` w `app.json`).
