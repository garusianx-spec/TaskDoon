-- Per-user theme mode and accent palette preferences (additive, nullable).
alter table users
  add column if not exists theme_mode text,
  add column if not exists theme_accent text;

alter table users
  drop constraint if exists users_theme_mode,
  add constraint users_theme_mode check (theme_mode is null or theme_mode in ('system', 'light', 'dark'));

alter table users
  drop constraint if exists users_theme_accent,
  add constraint users_theme_accent check (theme_accent is null or theme_accent in ('indigo', 'teal', 'violet', 'rose', 'amber', 'ocean'));
