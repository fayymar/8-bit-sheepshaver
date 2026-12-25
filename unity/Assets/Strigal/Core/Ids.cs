using System.Collections.Generic;

namespace Strigal.Core
{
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
