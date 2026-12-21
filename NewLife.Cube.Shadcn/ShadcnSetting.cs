using System.ComponentModel;
using NewLife.Configuration;
using XCode.Configuration;

namespace NewLife.Cube;

/// <summary>Shadcn skin settings</summary>
/// <remarks>Source text is English; translations live in Locales/*.yml and are resolved per request language.</remarks>
[DisplayName("Shadcn skin settings")]
[Description("Shadcn skin specific settings, stored in the parameter dictionary")]
[Config("Shadcn")]
public class ShadcnSetting : Config<ShadcnSetting>
{
    /// <summary>Point to the parameter dictionary table</summary>
    static ShadcnSetting() => Provider = new DbConfigProvider { UserId = 0, Category = "Shadcn" };

    /// <summary>Default theme. light - light mode; dark - dark mode; system - follow the browser preference</summary>
    [Description("Default theme. light - light mode; dark - dark mode; system - follow the browser preference")]
    [Category("Appearance")]
    public String DefaultTheme { get; set; } = "system";
}
