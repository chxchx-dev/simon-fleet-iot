// Extiende app.json. En EAS Build, GOOGLE_SERVICES_JSON es una variable de tipo
// archivo (ruta al google-services.json); en local se usa el archivo ignorado por git.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
  },
});
