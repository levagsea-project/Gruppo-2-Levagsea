"""Normalisation and Italian tokenisation (stemming happens outside SQLite)."""
import re
import unicodedata

import snowballstemmer

_stemmer = snowballstemmer.stemmer("italian")
_APOS = re.compile(r"[’'`´ʼ]")
_WORD = re.compile(r"[^\W_]+", re.UNICODE)

# Function words that carry no retrieval signal. Kept short on purpose.
_STOPWORDS = """
a ad al cos allo alla alle agli ai anche c che chi ci come con cosa cose cui da dal dallo dalla dalle dai dei del dell dello
della delle degli di dove gli e ed è era erano essere fu ha hanno ho i il in io la le lei li lo loro lui ma mi molto ne
nei nel nella nelle nello negli non o per perche perché piu più qual quale quali quando quanto quanti quella quelle
quelli quello questa queste questi questo se si sia sono su sua sue sui sul sulla sulle suo suoi sto ti tra tu tua tue
tuo tuoi tutto un una uno vi voi parlami dimmi dammi raccontami spiegami sai puoi d l s m t v
fa fai fanno fare faccio sta stai stanno stare va vai vanno può possono deve devono hai abbiamo avete aveva avevano sa so sanno
""".split()
# Second line: light verbs. Not added: "esiste", "vuole", "stato" (lo Stato), "fatto" (un fatto).


def fold(s: str) -> str:
    """NFC, case-folded, accents kept: the form used to compare names."""
    return unicodedata.normalize("NFC", s).casefold().strip()


def strip_accents(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


STOP = frozenset(strip_accents(w) for w in _STOPWORDS)


def words(s: str) -> list[str]:
    """Folded words, accent-free, elisions split (l'Archivio -> l, archivio)."""
    s = strip_accents(fold(_APOS.sub(" ", s)))
    return _WORD.findall(s)


def content_words(s: str) -> list[str]:
    return [w for w in words(s) if w not in STOP and (len(w) > 1 or w.isdigit())]


def stem(w: str) -> str:
    return _stemmer.stemWord(w)


def stems(s: str) -> list[str]:
    return [stem(w) for w in content_words(s)]


def stem_text(s: str) -> str:
    """Whole-text form stored in the FTS index: stems only, stopwords left out."""
    return " ".join(stems(s))
