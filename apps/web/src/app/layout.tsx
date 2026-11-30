import './globals.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import { THEME_INIT_SCRIPT } from '../lib/theme';
export const metadata={title:'Simon Fleet | Monitoreo IoT',description:'Prueba técnica de monitoreo vehicular'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:THEME_INIT_SCRIPT}}/></head><body>{children}</body></html>}
