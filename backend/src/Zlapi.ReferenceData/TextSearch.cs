using System.Globalization;
using System.Text;

namespace Zlapi.ReferenceData;

/// <summary>Accent- and case-insensitive matching across Greek and Latin spellings ("Μύτικας" ≈ "μυτικας" ≈ "mytikas").</summary>
public static class TextSearch
{
    private static readonly Dictionary<char, string> Greek = new()
    {
        ['α'] = "a",
        ['β'] = "v",
        ['γ'] = "g",
        ['δ'] = "d",
        ['ε'] = "e",
        ['ζ'] = "z",
        ['η'] = "i",
        ['θ'] = "th",
        ['ι'] = "i",
        ['κ'] = "k",
        ['λ'] = "l",
        ['μ'] = "m",
        ['ν'] = "n",
        ['ξ'] = "x",
        ['ο'] = "o",
        ['π'] = "p",
        ['ρ'] = "r",
        ['σ'] = "s",
        ['ς'] = "s",
        ['τ'] = "t",
        ['υ'] = "y",
        ['φ'] = "f",
        ['χ'] = "ch",
        ['ψ'] = "ps",
        ['ω'] = "o",
    };

    /// <summary>Lowercase, strip diacritics, unify final sigma, collapse non-alphanumerics to single spaces.</summary>
    public static string Normalize(string? s)
    {
        if (string.IsNullOrWhiteSpace(s))
        {
            return "";
        }

        var decomposed = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        var space = false;
        foreach (var ch in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            var c = ch == 'ς' ? 'σ' : ch;
            if (char.IsLetterOrDigit(c))
            {
                sb.Append(c);
                space = false;
            }
            else if (!space && sb.Length > 0)
            {
                sb.Append(' ');
                space = true;
            }
        }

        return sb.ToString().TrimEnd();
    }

    /// <summary>Greek → Latin (ELOT 743-like) on an already normalized string.</summary>
    public static string Transliterate(string normalized)
    {
        ArgumentNullException.ThrowIfNull(normalized);
        var sb = new StringBuilder(normalized.Length);
        foreach (var c in normalized)
        {
            sb.Append(Greek.TryGetValue(c, out var latin) ? latin : c.ToString());
        }

        return sb.ToString();
    }

    /// <summary>All searchable keys for a set of names: normalized forms and their transliterations.</summary>
    public static IReadOnlyList<string> Keys(params string?[] names) =>
        names.Select(Normalize).Where(n => n.Length > 0).SelectMany(n => new[] { n, Transliterate(n) }).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>0 = exact, 1 = prefix, 2 = word prefix, 3 = substring, null = no match.</summary>
    public static int? MatchRank(IReadOnlyList<string> keys, string query)
    {
        ArgumentNullException.ThrowIfNull(keys);
        var q = Normalize(query);
        if (q.Length == 0)
        {
            return null;
        }

        var qs = new[] { q, Transliterate(q) };
        int? best = null;
        foreach (var k in keys)
        {
            foreach (var x in qs)
            {
                int? r = k == x ? 0
                    : k.StartsWith(x, StringComparison.Ordinal) ? 1
                    : k.Contains(" " + x, StringComparison.Ordinal) ? 2
                    : k.Contains(x, StringComparison.Ordinal) ? 3
                    : null;
                if (r is { } v && (best is null || v < best))
                {
                    best = v;
                }
            }
        }

        return best;
    }
}
