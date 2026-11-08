using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Roblox.Website.Pages;

public class Home : RobloxPageModel
{
    public IActionResult OnGet()
    {
        return Redirect("/");
    }
}
