# Sintonia RolePlay

- `public/`: la web (lo único que se publica como archivos)
- `netlify/functions/`: código del servidor
- Las claves privadas van en las variables de entorno de Netlify, nunca en el repositorio.
- `supabase/`: base de datos de tickets y la función que comprueba la membresía en Discord

## Activar el acceso con Discord (una sola vez)

1. En discord.com/developers crea una aplicación y, en OAuth2, agrega el redirect `https://rzoeeeyjpmajpvycymzm.supabase.co/auth/v1/callback`.
2. En Supabase, Authentication, Providers, Discord: actívalo y pega el Client ID y el Client Secret.
3. En Authentication, URL Configuration: Site URL `https://sintoniarp.netlify.app` y Redirect URL `https://sintoniarp.netlify.app/**`.
