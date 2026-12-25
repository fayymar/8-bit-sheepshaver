using System.Collections.Generic;

namespace Strigal.Core
{
    /// <summary>Инструменты по ступеням. Попадают в сейвы, поэтому не переименовываются.</summary>
    public static class ToolIds
    {
        public const string Shears = "shears_spring";
        public const string Mechanical = "clipper_mechanical";
        public const string Electric = "clipper_electric";
        public const string Pro = "clipper_pro";
        public const string Industrial = "clipper_industrial";
        public const string System = "shearing_system";
        public static readonly IReadOnlyList<string> All = new[] { Shears, Mechanical, Electric, Pro, Industrial, System };
    }

    /// <summary>Стабильные ID. Попадают в сейвы, поэтому не переименовываются.</summary>
    public static class StationIds
    {
        public const string Pen = "pen_main";
        public const string Table = "table_manual_1";
        public const string Intake = "intake_ak45";
        public const string Shop = "shop_main";
        public static readonly IReadOnlyList<string> All = new[] { Pen, Table, Intake, Shop };
    }
}
