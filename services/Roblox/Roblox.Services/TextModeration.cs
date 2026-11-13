using System.Text;
using System.Text.RegularExpressions;

namespace Roblox.Services;

/// <summary>
/// Shared server-side text tagging for user-generated content.
/// Matched terms are replaced before content is saved or broadcast.
/// </summary>
public static class TextModeration
{
    // Match complete words, including common punctuation-based obfuscation such as s.h.i.t.
    private static readonly Regex TokenRegex = new(
        @"[\p{L}\p{N}]+(?:[^\p{L}\p{N}\s][\p{L}\p{N}]+)*",
        RegexOptions.Compiled);

    private static readonly HashSet<string> AllowedTerms = new(StringComparer.Ordinal)
    {
        "ass",
        "fuck",
        "badass",
    };

    // Exact normalized tokens and common variants. Keep this list conservative to avoid
    // accidental matches inside unrelated words.
    private static readonly HashSet<string> BlockedTerms = new(StringComparer.Ordinal)
    {
        "shit", "shits", "shitty", "bullshit",
        "bitch", "bitches", "bitchy", "bastard", "bastards",
        "asshole", "assholes", "motherfucker", "motherfuckers",
        "fucker", "fuckers", "fucking", "fucked", "fucks",
        "cunt", "cunts", "dick", "dicks", "cock", "cocks",
        "piss", "pissed", "pissy", "slut", "sluts", "whore", "whores",
        "nigger", "nigga", "kike", "faggot", "fag", "tranny", "dyke",
        "porn", "hentai", "rape", "hitler", "horny", "ngga", "nga", "nigge", "nigg", "nig", "kkk", "fggot", "fgot", "pussy", "pssy", "psy", "puss", "puh", "porn", "cp" 
    };

    // Also recognize words spaced or punctuated between letters (for example, "s h i t").
    private static readonly Regex[] FlexibleBlockedPatterns = BlockedTerms.Select(term =>
        new Regex(
            @"(?<![\p{L}\p{N}])" +
            string.Join(@"[\p{P}\p{S}\s]{0,2}", term.Select(c => Regex.Escape(c.ToString()))) +
            @"(?![\p{L}\p{N}])",
            RegexOptions.Compiled | RegexOptions.IgnoreCase)).ToArray();

    private static string Normalize(string value)
    {
        var input = value.ToLowerInvariant()
            .Replace('0', 'o').Replace('1', 'i').Replace('!', 'i')
            .Replace('3', 'e').Replace('4', 'a').Replace('@', 'a')
            .Replace('5', 's').Replace('$', 's').Replace('7', 't');
        var builder = new StringBuilder(input.Length);
        foreach (var c in input)
            if (char.IsLetterOrDigit(c))
                builder.Append(c);
        return Regex.Replace(builder.ToString(), @"(.)\1{2,}", "$1$1");
    }

    private static bool IsBlockedToken(string value)
    {
        var normalized = Normalize(value);
        if (AllowedTerms.Contains(normalized))
            return false;
        return BlockedTerms.Contains(normalized);
    }

    /// <summary>
    /// Replaces blocked words with #### while preserving the rest of the text.
    /// </summary>
    public static string TagText(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return value ?? string.Empty;

        var taggedValue = value;
        foreach (var pattern in FlexibleBlockedPatterns)
            taggedValue = pattern.Replace(taggedValue, "####");

        var matches = TokenRegex.Matches(taggedValue);
        if (matches.Count == 0)
            return taggedValue;

        var result = new StringBuilder(taggedValue.Length);
        var cursor = 0;
        foreach (Match match in matches)
        {
            result.Append(taggedValue, cursor, match.Index - cursor);
            result.Append(IsBlockedToken(match.Value) ? "####" : match.Value);
            cursor = match.Index + match.Length;
        }
        result.Append(taggedValue, cursor, taggedValue.Length - cursor);
        return result.ToString();
    }

    public static bool ContainsBlockedText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return false;
        return !string.Equals(TagText(value), value, StringComparison.Ordinal);
    }
}
