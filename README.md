# VaultChat

Encrypted chat and vault application with end-to-end encryption, TOTP 2FA, panic mode, and secure data storage.

## Features

- **End-to-End Encryption** - All messages encrypted with PBKDF2 + AES
- **2FA Authentication** - TOTP-based two-factor authentication
- **Panic Mode** - Instantly lock down your account
- **Wipe Mode** - Securely erase all data
- **SQLite Backend** - Fast local data storage

## Installation

```bash
npm install:all
npm run dev
```

Then open `http://localhost:5173` in your browser.

## Tech Stack

- **Frontend**: React + Vite
- **Backend**: Node.js + Express + Socket.io
- **Database**: SQLite3
- **Encryption**: Web Crypto API + PBKDF2

## Running

Development:
```bash
npm run dev
```

Production Build (Client):
```bash
npm run build
```

## License

MIT
