using System.Text;
using System.Text.RegularExpressions;

namespace Roblox.Services;

/// <summary>
/// Shared server-side text safety checks for user-generated content.
/// This is a baseline filter; user reports and moderator review are still needed.
/// </summary>
public static class TextModeration
{
    private static readonly string[] BlockedTerms =
    {
        "fuck", "shit", "bitch", "bastard", "asshole", "motherfucker",
        "cunt", "dick", "cock", "piss", "slut", "whore",
        "nigger", "nigga", "kike", "faggot", "fag", "tranny", "dyke",
        "porn", "hentai", "rape", "hitler"
    };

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
        return Regex.Replace(builder.ToString(), @"(.)\\1{2,}", "$1$1");
    }

    public static bool ContainsBlockedText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return false;

        var normalized = Normalize(value);
        foreach (var term in BlockedTerms)
        {
            // Avoid short-word false positives by requiring token boundaries
            // for terms shorter than five characters.
            if (term.Length < 5)
            {
                var tokens = Regex.Split(value.ToLowerInvariant(), @"[^a-z0-9]+");
                if (tokens.Any(token => Normalize(token) == term))
                    return true;
            }
            else if (normalized.Contains(term, StringComparison.Ordinal))
            {
                return true;
            }
        }
        return false;
    }
}
