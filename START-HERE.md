# Start Here — v20 Performance Optimized

Use this as a fresh folder. Do not copy it over an old folder.

Copy only your existing `.env.local` into this folder.

Do not copy:

```text
.next
node_modules
old package-lock.json
```

Install and test:

```bash
npm config set registry https://registry.npmjs.org/
npm install --no-audit --no-fund
npm run typecheck
npm run build
npm run dev:clean
```

Open:

```text
http://localhost:3000/
http://localhost:3000/request
http://localhost:3000/track
http://localhost:3000/driver/dashboard
http://localhost:3000/admin/dashboard
```

Database: this version does not require a new Supabase migration beyond the v19 repair. If you have not already run it, run:

```text
supabase/repair_v19_production.sql
```

Then verify:

```text
supabase/verify_v19_health.sql
```
