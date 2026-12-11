using System.ComponentModel;
using NewLife;
using NewLife.Cube;

namespace UserCenter.Areas.Test;

/// <summary>控件演示区域。覆盖全部字段类型，用于验证各皮肤对文本、数字、日期、布尔、枚举、附件、图片、富文本、Markdown、颜色、图标、LOV 等控件的渲染与提交。</summary>
[DisplayName("控件演示")]
[Menu(200)]
public class TestArea : AreaBase
{
    public TestArea() : base(nameof(TestArea).TrimSuffix("Area")) { }
}
