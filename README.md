# Food Planner

A mobile-first Expo app for planning South Indian meals from a local recipe catalog. Use guest mode with a device-only pantry, or create an account to keep a private cloud pantry. Choose meals and servings to get the closest recipes with scaled quantities, cooking steps, and serving suggestions. Confirming **Cooked this** deducts the used ingredients from pantry stock. Recipes remain in the local catalog.

## Run

```sh
npm install
npm run web
```

Use `npm start` to open the app on a device or simulator.

## Supabase accounts and pantry

The app uses Supabase email/password authentication and Google sign-in. Usernames and a synchronized copy of the account email are stored in `public.profiles`. Supabase Auth stores the email and securely hashes passwords in its protected `auth.users` system table; the app never stores plaintext passwords. Users can sign in with their unique username or phone number and password, or continue with Google. Google-created accounts receive a generated username. Pantry rows are protected by database row-level security and can only be read or changed by their owner.

1. Create a Supabase project and enable the Email auth provider.
2. Apply all SQL migrations, in timestamp order, from `supabase/migrations/` in the Supabase SQL Editor (or link the project and run `supabase db push`). The community migration creates the public posts feed, row-level access policies, and public image bucket.
3. Copy `.env.example` to `.env` and set your project URL and publishable key from Supabase **Project Settings → API**.
4. Install and sign in to the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), link this repository to the project, and deploy the username-login function:

   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy login-with-username
   ```

   The function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY`; never put that key in the app or `.env`.
5. In Supabase Auth, require email confirmation, configure a working email delivery provider, and set the minimum password length to 8. Users must confirm their email before signing in.
6. Restart Expo after setting `.env`.

To enable Google sign-in:

1. Create a **Web application** OAuth client in Google Cloud. Add your Supabase Auth callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI, and add your deployed site origin and local development origin as authorized JavaScript origins.
2. Enable Google under Supabase **Authentication → Providers**, then enter the Google client ID and client secret.
3. Add `foodplanner://**` and your web app's callback URL (for local web development, the URL shown by Expo) to Supabase **Authentication → URL Configuration → Redirect URLs**.

The `.env` file only connects the app to Supabase; it does not create database tables or deploy the login function. If sign-up fails while saving a new user, apply the migrations and check that the profile-creation trigger exists. If sign-in fails, deploy `login-with-username` and confirm its `verify_jwt = false` setting is applied.

On sign-up, existing device pantry stock is imported into that account once. New pantry changes are saved in Supabase and remain isolated between accounts. Favorites and weekly meal plans are also account-synced after applying the latest migrations; guest favorites and plans remain local to the device.

## Community

The Community tab lets anyone browse public posts. Signed-in users can share thoughts, dish ideas, and one photo per post. Photos are uploaded to the public `community-images` Supabase Storage bucket; the community migration restricts uploads to each user's own folder and limits image size to 8 MB. Apply the community migration before using the feed.

## Guest mode

Choose **Continue as guest** on the login screen to use the planner without Supabase or an account. Guest pantry stock is saved locally on that device only and is not synced or shared. From the Pantry tab, choose **Create account to sync** to sign up and import the guest pantry, or **Exit guest mode** to return to the login screen. Guest data remains on the device unless it is imported into a new account.

## Recipe matching

Recipes in `src/data/recipes.ts` specify meals, required and optional ingredients, per-serving quantities, instructions, and accompaniments. `src/lib/matchRecipes.ts` scores each eligible recipe, returns up to two matches, and flags weak pantry matches. `src/lib/formatSteps.ts` scales ingredient amounts to the selected party size and fills instruction placeholders.

The recipe catalog is intentionally local and finite. Missing required ingredients are shown on the result cards rather than preventing the closest recipes from appearing.

## Ingredient languages

Choose English, Tamil, Kannada, or Hindi from the ingredient-language selector on the Plan, Pantry, or results screen. The choice is saved on the device. Ingredient and category names are shown in the selected language when a translation is available, and ingredient search also matches English names. Recipe instructions and the rest of the app interface remain in English.

## Pantry

The Pantry tab stores each signed-in user's ingredient quantities in Supabase. Ingredients use a consistent default unit (for example, produce in kilograms, spices in ounces, eggs as pieces, and meat in grams); recipe units are converted when checking stock and deducting amounts. Stock is never consumed while browsing or planning. On a recipe card, choose **Cooked this** and confirm the preview to deduct quantities. A recipe cannot be marked cooked when required ingredients are missing or understocked.

Pantry changes update optimistically and can be undone from the confirmation toast. Pull down to refresh the Pantry or Plan tabs. Pantry rows can be swiped left to remove them.

## Saved meals and cooking mode

Save recipes from the results cards, add recipes to any of the next seven days, and review the plan and an aggregated shopping list in the **Saved** tab. Shopping quantities account for current pantry stock. Signed-in data is protected by row-level security in `recipe_favorites` and `weekly_meal_plan`; guest data stays on the device. Apply `supabase/migrations/20261210000000_saved_recipes_and_weekly_plan.sql` before using account sync.

The Profile tab has a manual light/dark theme selector. Results let you adjust servings and add missing ingredients to the pantry. **Start cooking mode** presents one instruction at a time, keeps the screen awake, and offers timers only when a recipe step explicitly states a duration.
