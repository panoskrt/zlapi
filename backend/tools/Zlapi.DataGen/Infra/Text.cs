using System.Globalization;
using System.Text;

namespace Zlapi.DataGen.Infra;

/// <summary>Greek/Latin text helpers: ELOT 743 transliteration, accent-insensitive normalisation and ASCII slugs.</summary>
internal static class Text
{
    private const string VoicelessAfterUpsilon = "θκξπσςτφχψ";

    public static bool IsGreek(string? s) =>
        s is not null && s.Any(c => c is >= 'Ͱ' and <= 'Ͽ' or >= 'ἀ' and <= '῿');

    public static bool IsLatin(string? s) => s is not null && s.Any(c => c is >= 'A' and <= 'Z' or >= 'a' and <= 'z');

    /// <summary>Lowercase, accents removed, final sigma folded: for fuzzy name matching.</summary>
    public static string Normalize(string s)
    {
        var decomposed = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(c == 'ς' ? 'σ' : c);
            }
        }

        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>Lowercase ASCII slug (a-z, 0-9, single dashes). Greek input is transliterated first.</summary>
    public static string Slug(string s)
    {
        var latin = IsGreek(s) ? Elot743(s) : s;
        var folded = Normalize(latin);
        var sb = new StringBuilder(folded.Length);
        var dash = false;
        foreach (var c in folded)
        {
            if (c is >= 'a' and <= 'z' or >= '0' and <= '9')
            {
                if (dash && sb.Length > 0)
                {
                    sb.Append('-');
                }

                sb.Append(c);
                dash = false;
            }
            else
            {
                dash = true;
            }
        }

        return sb.ToString();
    }

    /// <summary>Greek → Latin transliteration following ELOT 743 (the Greek standard used on road signs).</summary>
    public static string Elot743(string input)
    {
        var sb = new StringBuilder(input.Length + 8);
        var n = input.Length;
        var i = 0;
        while (i < n)
        {
            var orig = input[i];
            var c = BaseLetter(orig, out _);
            if (!IsGreekLetter(c))
            {
                sb.Append(orig);
                i++;
                continue;
            }

            var nextDiaeresis = false;
            var next = i + 1 < n ? BaseLetter(input[i + 1], out nextDiaeresis) : '\0';
            var wordStart = i == 0 || !char.IsLetter(input[i - 1]);
            string latin;
            var consumed = 1;

            switch (c)
            {
                case 'α' or 'ε' or 'ο' when next == 'ι' && !nextDiaeresis:
                    latin = c == 'α' ? "ai" : c == 'ε' ? "ei" : "oi";
                    consumed = 2;
                    break;
                case 'ο' when next == 'υ' && !nextDiaeresis:
                    latin = "ou";
                    consumed = 2;
                    break;
                case 'α' or 'ε' or 'η' when next == 'υ' && !nextDiaeresis:
                    {
                        var after = i + 2 < n ? BaseLetter(input[i + 2], out _) : '\0';
                        var voiceless = !IsGreekLetter(after) || VoicelessAfterUpsilon.Contains(after, StringComparison.Ordinal);
                        latin = (c == 'α' ? "a" : c == 'ε' ? "e" : "i") + (voiceless ? "f" : "v");
                        consumed = 2;
                        break;
                    }

                case 'γ' when next == 'γ':
                    latin = "ng";
                    consumed = 2;
                    break;
                case 'γ' when next == 'ξ':
                    latin = "nx";
                    consumed = 2;
                    break;
                case 'γ' when next == 'χ':
                    latin = "nch";
                    consumed = 2;
                    break;
                case 'μ' when next == 'π':
                    {
                        var after = i + 2 < n ? BaseLetter(input[i + 2], out _) : '\0';
                        latin = wordStart || !IsGreekLetter(after) ? "b" : "mp";
                        consumed = 2;
                        break;
                    }

                case 'ν' when next == 'τ' && wordStart:
                    latin = "d";
                    consumed = 2;
                    break;
                default:
                    latin = Single(c);
                    break;
            }

            if (char.IsUpper(orig))
            {
                var followingIndex = i + consumed;
                var allCaps = consumed > 1 ? char.IsUpper(input[i + 1])
                    : followingIndex < n && char.IsLetter(input[followingIndex]) && char.IsUpper(input[followingIndex]);
                latin = allCaps ? latin.ToUpperInvariant() : char.ToUpperInvariant(latin[0]) + latin[1..];
            }

            sb.Append(latin);
            i += consumed;
        }

        return sb.ToString();
    }

    private static bool IsGreekLetter(char c) => c is >= 'α' and <= 'ω';

    private static char BaseLetter(char c, out bool diaeresis)
    {
        var lower = char.ToLowerInvariant(c);
        diaeresis = lower is 'ϊ' or 'ϋ' or 'ΐ' or 'ΰ';
        return lower switch
        {
            'ά' => 'α',
            'έ' => 'ε',
            'ή' => 'η',
            'ί' or 'ϊ' or 'ΐ' => 'ι',
            'ό' => 'ο',
            'ύ' or 'ϋ' or 'ΰ' => 'υ',
            'ώ' => 'ω',
            'ς' => 'σ',
            _ => lower,
        };
    }

    private static string Single(char c) => c switch
    {
        'α' => "a",
        'β' => "v",
        'γ' => "g",
        'δ' => "d",
        'ε' => "e",
        'ζ' => "z",
        'η' => "i",
        'θ' => "th",
        'ι' => "i",
        'κ' => "k",
        'λ' => "l",
        'μ' => "m",
        'ν' => "n",
        'ξ' => "x",
        'ο' => "o",
        'π' => "p",
        'ρ' => "r",
        'σ' => "s",
        'τ' => "t",
        'υ' => "y",
        'φ' => "f",
        'χ' => "ch",
        'ψ' => "ps",
        'ω' => "o",
        _ => c.ToString(),
    };
}
