// I caratteri del sito, serviti dal nostro dominio (pacchetti @fontsource, licenza OFL) e non più da Google Fonts:
// il CSS di Google arrivava da un altro dominio e bloccava il primo disegno della pagina (Lighthouse: circa 0,8 s).
// Solo i pesi che usiamo. Si importano i file per peso (400.css…), non quelli di un solo alfabeto (latin-400.css):
// solo i primi dichiarano unicode-range, così il browser scarica il file latin e quello latin-ext solo se nella pagina
// c'è un carattere che ne ha bisogno. Tutti con font-display: swap.
//   Cinzel            titoli (--font-display, --serif)            500–800, variabile
//   Cinzel Decorative miniature (--font-miniatura)                700
//   EB Garamond       prosa e citazioni (--font-prosa)            400 500 400 corsivo
//   Fira Sans         testo (--font-sans, --sans)                 400 500 600 700
import './styles/fonts.css' // Cinzel variabile: tutti i pesi in un file solo
import '@fontsource/cinzel-decorative/700.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/500.css'
import '@fontsource/eb-garamond/400-italic.css'
import '@fontsource/fira-sans/400.css'
import '@fontsource/fira-sans/500.css'
import '@fontsource/fira-sans/600.css'
import '@fontsource/fira-sans/700.css'
