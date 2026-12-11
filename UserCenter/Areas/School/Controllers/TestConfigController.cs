using System.ComponentModel;
using IoTServer;
using NewLife.Cube;

namespace UserCenter.Areas.School.Controllers;

/// <summary></summary>
[SchoolArea]
[DisplayName("测试配置")]
public class TestConfigController : ConfigController<IoTSetting>
{
}
