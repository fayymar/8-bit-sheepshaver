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
        public const string Door = "door_7";
        public static readonly IReadOnlyList<string> All = new[] { Pen, Table, Intake, Shop };
    }

    /// <summary>Работники и их станции. Попадают в сейвы, поэтому не переименовываются. Номера с единицы.</summary>
    public static class CrewIds
    {
        public const int MaxHelpers = 6, MaxAuto = 16, MaxStations = MaxHelpers + MaxAuto, BeltSlots = 64;
        /// <summary>Шерсть на конвейере между контейнерами и приёмкой.</summary>
        public const string WoolBelt = "wool_belt";
        // имена нужны каждый кадр, поэтому составлены заранее
        static readonly string[] helpers = Names("helper_", MaxHelpers), autos = Names("auto_", MaxAuto), belts = Names("belt_", BeltSlots),
            drovers = Names("drover_", 9), apprentices = Names("apprentice_", 9), loaders = Names("loader_", 9);
        static string[] Names(string prefix, int n) { var a = new string[n]; for (var i = 0; i < n; i++) a[i] = prefix + (i + 1); return a; }

        /// <summary>Станция подмастерья (первые шесть) или автостанция: на ней стоит овца, рядом контейнер с шерстью.</summary>
        public static string Station(int i) => i < MaxHelpers ? helpers[i] : autos[i - MaxHelpers];
        public static string Drover(int i) => drovers[i];
        public static string Apprentice(int i) => apprentices[i];
        public static string Loader(int i) => loaders[i];
        /// <summary>Место на ленте подачи: на каждом одна овца.</summary>
        public static string Belt(int i) => belts[i];
        /// <summary>Номер места на ленте или −1.</summary>
        public static int BeltSlot(string id) => id.StartsWith("belt_", System.StringComparison.Ordinal) ? System.Array.IndexOf(belts, id) : -1;

        static bool Is(string id, string[] names) => System.Array.IndexOf(names, id) >= 0;
        public static bool IsAuto(string id) => Is(id, autos);
        public static bool IsStation(string id) => Is(id, helpers) || Is(id, autos);
        public static bool IsWorker(string id) => Is(id, drovers) || Is(id, apprentices) || Is(id, loaders);
        public static bool IsCrew(string id) => id != "" && (IsStation(id) || IsWorker(id) || BeltSlot(id) >= 0);
        /// <summary>У кого может лежать шерсть: контейнер, подмастерье, грузчик или конвейер.</summary>
        public static bool CanCarry(string id) => IsStation(id) || Is(id, apprentices) || Is(id, loaders) || id == WoolBelt;
    }
}
