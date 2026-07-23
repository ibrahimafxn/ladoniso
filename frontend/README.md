# Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.3.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Mobile and PWA distribution

See [MOBILE_DISTRIBUTION.md](./MOBILE_DISTRIBUTION.md) for the supported delivery channels:

- responsive web app for browsers;
- installable PWA;
- Android APK/AAB through Capacitor;
- iOS app through Capacitor (build/signing done in Xcode on a Mac).

## PWA cache policy

The Angular service worker should cache only the shared, stable app surface. Keep user-specific and role-specific data live.

### Cache globally

- App shell: `index.html`, `/*.js`, `/*.css`, `manifest.webmanifest`, `favicon.ico`
- Static assets: `assets/icons/**`, `assets/i18n/**`
- Shared school data:
  - `GET /api/v1/sections`
  - `GET /api/v1/agenda`
  - `GET /api/v1/animations`
  - `GET /api/v1/posts-du-jour`

### Keep live only

- Auth: `/api/v1/auth/**`
- Student data: `/api/v1/eleves/**`, `/api/v1/consentements/**`, `/api/v1/sante/**`, `/api/v1/portfolio/**`, `/api/v1/rgpd/**`
- Attendance and learning: `/api/v1/presences/**`, `/api/v1/acquis/**`, `/api/v1/vie-quotidienne/**`, `/api/v1/appreciations/**`
- Messaging and alerts: `/api/v1/messages/**`, `/api/v1/notifications/**`, `/devices/push-token`
- Finance and admin: `/api/v1/frais/**`, `/api/v1/subscriptions/**`, `/api/v1/users/**`, `/api/v1/parents`, `/api/v1/teacher-profiles/**`
- Operations: `/api/health/**`, `/metrics`, `/api/v1/dashboard/**`, `/api/v1/referentiel/**`, `/api/v1/sms/**`

Rule of thumb: cache what is shared, stable, and low risk. Everything tied to a user account, a role, a mutation, or a specific school context stays network-first.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
