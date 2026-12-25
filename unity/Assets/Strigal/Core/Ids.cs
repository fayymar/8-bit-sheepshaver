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

    /// <summary>Улучшения магазина, кроме инструментов. Попадают в сейвы, поэтому не переименовываются.</summary>
    public static class UpgradeIds
    {
        public const string ShearSpeed = "shear_speed", ShearWidth = "shear_width";
        public const string Bag = "bag", WalkSpeed = "walk_speed", LeadSpeed = "lead_speed";
        public const string Sheep = "sheep", Pen = "pen", Pasture = "pasture";
        public const string TableTurn = "table_turn", TableLight = "table_light";
        public const string Drovers = "drovers", DroverSpeed = "drover_speed", Apprentices = "apprentices", ApprenticeSpeed = "apprentice_speed";
        public const string Containers = "containers", Loaders = "loaders", LoaderCapacity = "loader_capacity";
        public const string AutoStations = "auto_stations", AutoSpeed = "auto_speed", FeedConveyor = "feed_conveyor", WoolConveyor = "wool_conveyor";
        public const string Dog = "dog", DogTraining = "dog_training", DogNose = "dog_nose", DogDelivery = "dog_delivery";
        public static readonly IReadOnlyList<string> All = new[]
        {
            ShearSpeed, ShearWidth, Bag, WalkSpeed, LeadSpeed, Sheep, Pen, Pasture, TableTurn, TableLight,
            Drovers, DroverSpeed, Apprentices, ApprenticeSpeed, Containers, Loaders, LoaderCapacity,
            AutoStations, AutoSpeed, FeedConveyor, WoolConveyor, Dog, DogTraining, DogNose, DogDelivery,
        };
    }

    /// <summary>Стабильные ID. Попадают в сейвы, поэтому не переименовываются.</summary>
    public static class StationIds
    {
        public const string Pen = "pen_main";
        public const string Table = "table_manual_1";
        /// <summary>Отдельный ручной стол только для золотых овец. Появляется, когда открыто золото.</summary>
        public const string GoldTable = "table_gold";
        public const string Dog = "dog";
        public const string Intake = "intake_ak45";
        public const string Shop = "shop_main";
        public static readonly IReadOnlyList<string> All = new[] { Pen, Table, Intake, Shop };
    }
}
