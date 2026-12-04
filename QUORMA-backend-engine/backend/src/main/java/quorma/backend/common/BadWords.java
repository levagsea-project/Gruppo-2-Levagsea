package quorma.backend.common;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Finds bad words in a player's name (username, display name). The words are in the classpath files
 * {@code badwords/badword-it.txt} and {@code badwords/badword-en.txt}, read once.
 *
 * <p>File format, one entry per line ({@code #} starts a comment, blank lines are skipped), lowercase letters only:
 * <ul>
 *   <li>{@code word}: refused anywhere in the name ({@code merdaccia} is refused by {@code merd});</li>
 *   <li>{@code =word}: refused only as the whole name or a whole part of it between digits and {@code _ . -}, for
 *       short words that hide in innocent ones ({@code =ass} refuses {@code the.ass}, not {@code classic});</li>
 *   <li>{@code !word}: allowed, cut out of the name before the search ({@code !scunthorpe}).</li>
 * </ul>
 *
 * <p>Before the search the name is lowercased and the usual digit swaps are undone ({@code 0}=o, {@code 1}=i or l,
 * {@code 3}=e, {@code 4}=a, {@code 5}=s, {@code 7}=t, {@code 8}=b). The name is then split into parts at
 * {@code _ . -} and the other digits; each part is searched, and so is each run of neighbouring parts where one of two
 * neighbours has at most 2 letters ({@code C_4_z_z_0} is read as {@code cazzo}). A letter of a word may be repeated in
 * the name ({@code fuuuck}). A word list only stops the obvious cases, never a determined player.
 */
public final class BadWords {

    static final List<String> FILES = List.of("badwords/badword-it.txt", "badwords/badword-en.txt");

    private static final BadWords STANDARD = loadStandard();

    private final List<Pattern> anywhere;
    private final List<Pattern> whole;
    private final List<Pattern> allowed;

    private BadWords(List<Pattern> anywhere, List<Pattern> whole, List<Pattern> allowed) {
        this.anywhere = List.copyOf(anywhere);
        this.whole = List.copyOf(whole);
        this.allowed = List.copyOf(allowed);
    }

    /** The lists bundled with the backend. */
    public static BadWords standard() {
        return STANDARD;
    }

    /** Builds a filter from the lines of one or more list files; {@code source} only names them in errors. */
    static BadWords parse(String source, List<String> lines) {
        List<Pattern> anywhere = new ArrayList<>();
        List<Pattern> whole = new ArrayList<>();
        List<Pattern> allowed = new ArrayList<>();
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            int hash = line.indexOf('#');
            String entry = (hash >= 0 ? line.substring(0, hash) : line).strip();
            if (entry.isEmpty()) {
                continue;
            }
            List<Pattern> target = anywhere;
            if (entry.charAt(0) == '=') {
                target = whole;
                entry = entry.substring(1);
            } else if (entry.charAt(0) == '!') {
                target = allowed;
                entry = entry.substring(1);
            }
            if (!entry.matches("[a-z]+")) {
                throw new IllegalArgumentException(
                        source + ":" + (i + 1) + ": an entry is lowercase letters a-z, optionally after = or !");
            }
            target.add(toPattern(entry));
        }
        return new BadWords(anywhere, whole, allowed);
    }

    /** True when the name holds a bad word. A null or empty name holds none. */
    public boolean matches(String name) {
        if (name == null || name.isEmpty()) {
            return false;
        }
        String lower = name.toLowerCase(Locale.ROOT);
        return matchesNormalised(normalise(lower, 'i')) || matchesNormalised(normalise(lower, 'l'));
    }

    private boolean matchesNormalised(String normalised) {
        List<String> parts = new ArrayList<>();
        for (String part : normalised.split("[^a-z]+")) {
            if (!part.isEmpty()) {
                parts.add(part);
            }
        }
        List<String> candidates = new ArrayList<>(parts);
        candidates.addAll(groups(parts));
        for (String candidate : candidates) {
            for (Pattern p : whole) {
                if (p.matcher(candidate).matches()) {
                    return true;
                }
            }
            String searched = candidate;
            for (Pattern p : allowed) {
                // A space never matches a word, so a bad word cannot be made of the two sides of an allowed one.
                searched = p.matcher(searched).replaceAll(" ");
            }
            for (Pattern p : anywhere) {
                if (p.matcher(searched).find()) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Neighbouring parts joined when one of the two is at most 2 letters, so {@code f_u_c_k} and {@code sh.it} are read
     * as one word, while {@code sushi_tom} is not read as {@code sushitom}.
     */
    private static List<String> groups(List<String> parts) {
        List<String> groups = new ArrayList<>();
        StringBuilder group = new StringBuilder();
        String previous = null;
        for (String part : parts) {
            if (previous != null && previous.length() > 2 && part.length() > 2) {
                groups.add(group.toString());
                group.setLength(0);
            }
            group.append(part);
            previous = part;
        }
        if (!group.isEmpty()) {
            groups.add(group.toString());
        }
        return groups;
    }

    /** Lowercased name with the digit swaps undone; {@code one} is the letter a 1 stands for. */
    private static String normalise(String lower, char one) {
        StringBuilder sb = new StringBuilder(lower.length());
        for (int i = 0; i < lower.length(); i++) {
            char c = lower.charAt(i);
            sb.append(switch (c) {
                case '0' -> 'o';
                case '1' -> one;
                case '3' -> 'e';
                case '4', '@' -> 'a';
                case '5', '$' -> 's';
                case '7' -> 't';
                case '8' -> 'b';
                default -> c;
            });
        }
        return sb.toString();
    }

    /** {@code cazzo} becomes {@code c{1,}a{1,}z{2,}o{1,}}: each run of a letter, at least as long, possibly longer. */
    private static Pattern toPattern(String word) {
        StringBuilder regex = new StringBuilder();
        int i = 0;
        while (i < word.length()) {
            char c = word.charAt(i);
            int run = 1;
            while (i + run < word.length() && word.charAt(i + run) == c) {
                run++;
            }
            regex.append(c).append('{').append(run).append(",}");
            i += run;
        }
        return Pattern.compile(regex.toString());
    }

    private static BadWords loadStandard() {
        List<String> lines = new ArrayList<>();
        for (String file : FILES) {
            try (InputStream in = BadWords.class.getClassLoader().getResourceAsStream(file)) {
                if (in == null) {
                    throw new IllegalStateException("Missing classpath resource " + file);
                }
                // Each file is parsed on its own first, so an error names the right file and line.
                List<String> fileLines = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))
                        .lines().toList();
                parse(file, fileLines);
                lines.addAll(fileLines);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
        return parse(String.join(", ", FILES), lines);
    }
}
