using System.ComponentModel;
using Microsoft.AspNetCore.Mvc;
using NewLife.Cube.ViewModels;

namespace NewLife.Cube.Areas.Admin.Controllers;

/// <summary>Shadcn skin settings controller</summary>
[DisplayName("Shadcn skin settings")]
[Description("Shadcn skin specific settings, stored in the parameter dictionary")]
[AdminArea]
[Menu(31, true, Icon = "Skin", LastUpdate = "20261221")]
public class ShadcnController : ConfigController<ShadcnSetting>
{
    /// <summary>Get fields. Provide readable options for the default theme.</summary>
    /// <param name="kind">View kind</param>
    /// <returns>Field metadata list</returns>
    protected override IList<DataField> OnGetFields(ViewKinds kind)
    {
        var list = base.OnGetFields(kind);
        var field = list.FirstOrDefault(e => e.Name == nameof(ShadcnSetting.DefaultTheme));
        if (field != null)
        {
            field.DataSource = _ => new Dictionary<String, String>
            {
                ["system"] = L.T("Follow system"),
                ["light"] = L.T("Light"),
                ["dark"] = L.T("Dark"),
            };
        }
        return list;
    }
}
