# Mettre l'application en ligne

## 1. La base de données (Supabase)
1. Crée un compte sur https://supabase.com, puis un projet. Région : **Canada (Central)**. Garde le mot de passe de la base dans un endroit sûr.
2. Ouvre **SQL Editor**, colle tout le contenu de `application/db/schema.sql`, puis clique sur **Run**.
3. Clique sur **Connect** en haut et copie l'adresse **Transaction pooler** (port 6543). Remplace `[YOUR-PASSWORD]` par ton mot de passe.

## 2. Les clés
Dans le dossier `application`, lance `npm run cles`. Garde les trois lignes affichées pour la suite. Ne les mets jamais sur GitHub : le dépôt est public.

## 3. L'application (Vercel)
1. Envoie ce dossier sur GitHub.
2. Sur https://vercel.com, crée un projet à partir du dépôt. **Root Directory : `application`**.
3. Ajoute ces variables avant de lancer :

| Nom | Valeur |
|---|---|
| `DATABASE_URL` | l'adresse copiée chez Supabase |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `ROBOT_SECRET` | les trois lignes de l'étape 2 |
| `VAPID_SUBJECT` | l'adresse de l'application, par exemple `https://mon-app.vercel.app` |

## 4. Le robot (GitHub)
Dans le dépôt : **Settings > Secrets and variables > Actions**.
- Onglet **Secrets** : `ROBOT_SECRET`, la même valeur que chez Vercel.
- Onglet **Variables** : `APP_URL`, l'adresse de l'application.

## 5. Les comptes (Supabase, facultatif)
Dans **Authentication > URL Configuration** :
- **Site URL** : l'adresse de l'application.
- **Redirect URLs** : la même adresse, suivie de `/connexion*`.

`SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`, chez Vercel, remplacent le projet Supabase inscrit dans `lib/courriel.ts`. L'envoi inclus de Supabase n'écrit qu'aux membres du projet, deux courriels par heure.

Quand `application/db/schema.sql` change, relance-le dans **SQL Editor** avant d'envoyer le code : il garde les données déjà là.

## 6. Tes appareils
1. Ouvre l'application, va dans **Réglages**, installe-la, puis active les alertes. Sur iPhone, installe-la d'abord depuis Safari : Partager, puis « Sur l'écran d'accueil ».
2. Touche **Envoyer une alerte d'essai**.
3. GitHub peut suspendre le robot si le dépôt ne change pas pendant 60 jours. Il prévient par courriel : un clic sur **Enable workflow**, dans l'onglet Actions, le relance.

## Essayer sur l'ordinateur, sans compte
Dans `application` : `npm install`, puis `npm run local`, et ouvre http://localhost:3000.
