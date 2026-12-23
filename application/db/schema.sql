-- Base de Veille animation 3D. Peut être relancé sans risque : rien n'est effacé.
create table if not exists studios (
  id text primary key,
  nom text not null,
  secteurs text[] not null default '{}',
  region text not null default '',
  site text not null default '',
  liste boolean not null default true,
  surveille boolean not null default false,
  premier_releve_le timestamptz,
  dernier_succes_le timestamptz,
  erreur text
);

create table if not exists offres (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,
  studio_id text not null references studios(id),
  titre text not null,
  lieu text not null default '',
  regions text[] not null default '{}', -- vide : au Canada, sans précision
  url text not null,
  emploi text,
  distance boolean not null default false,
  publiee_le timestamptz,
  reperee_le timestamptz not null default now(),
  fermee_le timestamptz
);
create index if not exists offres_ouvertes on offres (studio_id) where fermee_le is null;

create table if not exists appareils (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  nom text not null default '',
  secteurs text[] not null default '{animation,vfx,jeu}',
  regions text[] not null default '{QC,ON,BC,PRAIRIES,ATLANTIQUE}',
  distance boolean not null default true,
  silence_nuit boolean not null default false,
  cree_le timestamptz not null default now(),
  dernier_essai_le timestamptz
);

-- File d'envoi : une ligne par offre et par appareil, donc jamais deux alertes pour la même offre.
create table if not exists envois (
  offre_id uuid not null references offres(id) on delete cascade,
  appareil_id uuid not null references appareils(id) on delete cascade,
  etat text not null default 'attente' check (etat in ('attente', 'envoye', 'abandonne')),
  essais int not null default 0,
  prochain_essai_le timestamptz not null default now(),
  envoye_le timestamptz,
  erreur text,
  primary key (offre_id, appareil_id)
);
create index if not exists envois_attente on envois (prochain_essai_le) where etat = 'attente';

create table if not exists passages (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  studios_ok int not null,
  studios_en_erreur int not null,
  nouvelles int not null
);

-- Supabase expose ces tables sur Internet : sans règle d'accès, seul le serveur de l'application peut les lire.
alter table studios enable row level security;
alter table offres enable row level security;
alter table appareils enable row level security;
alter table envois enable row level security;
alter table passages enable row level security;

-- Compte facultatif : ses réglages sont copiés sur chaque appareil connecté.
create table if not exists comptes (
  id uuid primary key, -- le même que dans auth.users, chez Supabase
  courriel text not null,
  palette text,
  secteurs text[], -- vide (null) tant qu'aucun appareil connecté n'a activé les alertes
  regions text[],
  distance boolean,
  silence_nuit boolean,
  cree_le timestamptz not null default now()
);

-- Un appareil connecté. Le témoin gardé par le navigateur n'est jamais écrit ici, seulement son empreinte.
create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  empreinte text not null unique,
  compte_id uuid not null references comptes(id) on delete cascade,
  appareil_id uuid references appareils(id) on delete set null,
  nom text not null default '',
  choix_en_attente boolean not null default true, -- jusqu'à ce qu'on ait choisi quels réglages garder
  cree_le timestamptz not null default now()
);

-- Connexions en cours : le lien du courriel prouve l'adresse, puis affiche le code à entrer dans l'application.
create table if not exists connexions (
  id uuid primary key default gen_random_uuid(),
  courriel text not null,
  verificateur text not null,
  lien text unique,
  compte_id uuid,
  code text,
  code_expire_le timestamptz,
  essais int not null default 0,
  cree_le timestamptz not null default now()
);
alter table comptes enable row level security;
alter table sessions enable row level security;
alter table connexions enable row level security;
