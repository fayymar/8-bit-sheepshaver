using System;
using System.Collections.Generic;
using System.Linq;

namespace Strigal.Core
{
    /// <summary>
    /// Овца всегда ровно в одном состоянии:
    /// Growing → ReadyNormal → Reserved (позвали, идёт к игроку) → InTransit (на поводке) → OnStation (на столе) → Returning → Growing.
    /// </summary>
    public enum SheepState { Growing, ReadyNormal, Reserved, InTransit, OnStation, Returning }

    public sealed class SheepRecord
    {
        public const int WoolSegments = 70, FullSegment = 1000;
        public readonly string Id;
        public SheepState State = SheepState.ReadyNormal;
        /// <summary>Кто держит овцу: ID игрока или станции. Пусто, если никто.</summary>
        public string Owner = "";
        public long RegrowMsLeft;
        /// <summary>Сколько граммов с этого руна уже начислено.</summary>
        public long GramsTaken;
        /// <summary>Шерсть золотая: выпала при отрастании и держится, пока овцу не достригут.</summary>
        public bool Golden;
        /// <summary>Остаток шерсти по сегментам, 0…1000.</summary>
        public readonly int[] Wool = new int[WoolSegments];

        public SheepRecord(string id) { Id = id; Regrow(); }

        public void Regrow()
        {
            State = SheepState.ReadyNormal;
            Owner = "";
            RegrowMsLeft = 0;
            GramsTaken = 0;
            Golden = false;
            for (var i = 0; i < Wool.Length; i++) Wool[i] = FullSegment;
        }
    }

    /// <summary>
    /// Схема 1 (M1): деньги, масса, точки. Схема 2 (M2): добавлены мешок, стадо и список улучшений.
    /// Схема 3 (M3): вместо списка — уровни общих улучшений, купленные и выбранный инструмент; «Острые ножницы» стали первым уровнем скорости.
    /// Схема 4 (M4): число выполненных планов и уровни остальных улучшений.
    /// Схема 5 (M7): золотые овцы, их случайный ряд и имя собаки.
    /// Схема 6 (M8): шерсть в контейнерах станций и в руках работников.
    /// Схема 7 (M9): овцы и шерсть на автостанциях, лента подачи и конвейер шерсти.
    /// Схема 8 (M10): сколько событий планов уже показано игроку.
    /// Схема 9 (M12): прочитанные письма, шаги в помещении №7 и финал.
    /// Схема 10 (M15): контрольная сумма: изменённая цифра замечается, и вместо испорченного файла берётся резервный.
    /// Недостающее заполняется:
    /// при чтении схемы 1 они пустые, стадо создаёт Farm. Планы по старому зачёту догоняет Farm.
    /// </summary>
    public sealed class SaveData
    {
        public const int CurrentSchema = 10, DogNameMax = 12;

        public string BalanceVersion = "none";
        public long Coins;
        /// <summary>Недоначисленная часть монеты, в тысячных (0…999): дробление партии не меняет доход.</summary>
        public long CoinRemainderMilli;
        public long FactGrams;
        public long CreditedGrams;
        /// <summary>ID точек, которыми игрок уже пользовался. Неизвестные ID сохраняются как есть.</summary>
        public readonly SortedSet<string> StationsUsed = new SortedSet<string>(StringComparer.Ordinal);
        public long BagGrams;
        public long SpeedLevel, WidthLevel;
        public readonly SortedSet<string> Tools = new SortedSet<string>(StringComparer.Ordinal) { ToolIds.Shears };
        public string SelectedTool = ToolIds.Shears;
        /// <summary>Сколько производственных планов выполнено. Не уменьшается, поэтому план не выполняется дважды.</summary>
        public long PlansCompleted;
        /// <summary>Сколько событий планов выдано, по порядку Milestones. Не уменьшается, поэтому событие не повторяется.</summary>
        public long MilestonesGiven;
        /// <summary>Купленные уровни улучшений, кроме инструментов, скорости и ширины. Нулевых уровней здесь нет.</summary>
        public readonly SortedDictionary<string, long> Upgrades = new SortedDictionary<string, long>(StringComparer.Ordinal);
        /// <summary>Состояние случайного ряда золота. Хранится в сейве: перезагрузка не даёт новой попытки.</summary>
        public long GoldRandom = 1;
        /// <summary>Сколько золотых овец появилось за игру. Первая гарантирована.</summary>
        public long GoldenSeen;
        /// <summary>Имя собаки; пусто — имя по умолчанию на языке игры.</summary>
        public string DogName = "";
        /// <summary>Граммы в контейнерах станций и в руках работников, по их ID. Нулей здесь нет.</summary>
        public readonly SortedDictionary<string, long> Cargo = new SortedDictionary<string, long>(StringComparer.Ordinal);
        /// <summary>ID прочитанных писем. Пришло ли письмо, следует из остального состояния.</summary>
        public readonly SortedSet<string> LettersRead = new SortedSet<string>(StringComparer.Ordinal);
        /// <summary>Что сделано в помещении №7, по RoomSteps.</summary>
        public readonly SortedSet<string> Room = new SortedSet<string>(StringComparer.Ordinal);
        /// <summary>Чем закончилось прохождение, по EndingIds; пусто — ещё идёт.</summary>
        public string Ending = "";
        public readonly List<SheepRecord> Sheep = new List<SheepRecord>();
    }

    public sealed class NewerSchemaException : Exception
    {
        public NewerSchemaException(long version) : base("save schema " + version + " is newer than " + SaveData.CurrentSchema) { }
    }

    public static class SaveCodec
    {
        public static string Encode(SaveData d)
        {
            Validate(d);
            return Seal(MiniJson.Write(new Dictionary<string, object>
            {
                ["schemaVersion"] = SaveData.CurrentSchema,
                ["balanceVersion"] = d.BalanceVersion,
                ["coins"] = d.Coins,
                ["coinRemainderMilli"] = d.CoinRemainderMilli,
                ["factGrams"] = d.FactGrams,
                ["creditedGrams"] = d.CreditedGrams,
                ["stationsUsed"] = d.StationsUsed.Cast<object>().ToList(),
                ["bagGrams"] = d.BagGrams,
                ["speedLevel"] = d.SpeedLevel,
                ["widthLevel"] = d.WidthLevel,
                ["tools"] = d.Tools.Cast<object>().ToList(),
                ["selectedTool"] = d.SelectedTool,
                ["plansCompleted"] = d.PlansCompleted,
                ["milestonesGiven"] = d.MilestonesGiven,
                ["lettersRead"] = d.LettersRead.Cast<object>().ToList(),
                ["room"] = d.Room.Cast<object>().ToList(),
                ["ending"] = d.Ending,
                ["upgrades"] = d.Upgrades.ToDictionary(x => x.Key, x => (object)x.Value),
                ["goldRandom"] = d.GoldRandom,
                ["goldenSeen"] = d.GoldenSeen,
                ["dogName"] = d.DogName,
                ["cargo"] = d.Cargo.ToDictionary(x => x.Key, x => (object)x.Value),
                ["sheep"] = d.Sheep.Select(s => (object)new Dictionary<string, object>
                {
                    ["id"] = s.Id,
                    ["state"] = s.State.ToString(),
                    ["owner"] = s.Owner,
                    ["regrowMsLeft"] = s.RegrowMsLeft,
                    ["gramsTaken"] = s.GramsTaken,
                    ["golden"] = s.Golden,
                    // нетронутое руно не расписываем по сегментам
                    ["wool"] = s.Wool.All(w => w == SheepRecord.FullSegment) ? new List<object>() : s.Wool.Cast<object>().ToList(),
                }).ToList(),
            }));
        }

        const string CheckKey = "check";
        /// <summary>Дописать контрольную сумму последним полем.</summary>
        static string Seal(string text) => text.Substring(0, text.Length - 3) + ",\n  \"" + CheckKey + "\": \"" + Sum(text) + "\"\n}\n";

        /// <summary>FNV-1a, 64 бита. Это защита от порчи файла, а не от намеренной правки.</summary>
        static string Sum(string text)
        {
            var h = 14695981039346656037UL;
            foreach (var c in text) h = unchecked((h ^ c) * 1099511628211UL);
            return h.ToString("x16");
        }

        /// <exception cref="NewerSchemaException">Сейв из более новой версии игры.</exception>
        /// <exception cref="FormatException">Повреждён.</exception>
        public static SaveData Decode(string json)
        {
            if (!(MiniJson.Parse(json) is Dictionary<string, object> map)) throw new FormatException("save: not an object");
            var schema = Get<long>(map, "schemaVersion");
            if (schema > SaveData.CurrentSchema) throw new NewerSchemaException(schema);
            if (schema < 1) throw new FormatException("save: bad schemaVersion " + schema);
            if (schema >= 10)
            {
                var check = Get<string>(map, CheckKey);
                map.Remove(CheckKey);
                if (check != Sum(MiniJson.Write(map))) throw new FormatException("save: checksum");
            }
            var d = new SaveData
            {
                BalanceVersion = Get<string>(map, "balanceVersion"),
                Coins = Get<long>(map, "coins"),
                CoinRemainderMilli = Get<long>(map, "coinRemainderMilli"),
                FactGrams = Get<long>(map, "factGrams"),
                CreditedGrams = Get<long>(map, "creditedGrams"),
            };
            AddIds(map, "stationsUsed", d.StationsUsed);
            if (schema >= 2)
            {
                d.BagGrams = Get<long>(map, "bagGrams");
                if (schema == 2)
                {
                    var old = new SortedSet<string>(StringComparer.Ordinal);
                    AddIds(map, "upgrades", old);
                    if (old.Remove("sharp_shears_1")) d.SpeedLevel = 1;
                    if (old.Count > 0) throw new FormatException("save: unknown upgrade");
                }
                foreach (var item in Get<List<object>>(map, "sheep"))
                    d.Sheep.Add(DecodeSheep(item as Dictionary<string, object> ?? throw new FormatException("save: bad sheep"), schema));
            }
            if (schema >= 3)
            {
                d.SpeedLevel = Get<long>(map, "speedLevel");
                d.WidthLevel = Get<long>(map, "widthLevel");
                AddIds(map, "tools", d.Tools);
                d.SelectedTool = Get<string>(map, "selectedTool");
            }
            if (schema >= 4)
            {
                d.PlansCompleted = Get<long>(map, "plansCompleted");
                foreach (var x in Get<Dictionary<string, object>>(map, "upgrades")) d.Upgrades.Add(x.Key, x.Value is long level ? level : throw new FormatException("save: bad upgrade"));
            }
            if (schema >= 5)
            {
                d.GoldRandom = Get<long>(map, "goldRandom");
                d.GoldenSeen = Get<long>(map, "goldenSeen");
                d.DogName = Get<string>(map, "dogName");
            }
            // старому сейву свой ряд: иначе золото у всех выпадало бы одинаково
            else d.GoldRandom = d.FactGrams * 31 + d.Coins + 1;
            if (schema >= 6)
                foreach (var x in Get<Dictionary<string, object>>(map, "cargo")) d.Cargo.Add(x.Key, x.Value is long grams ? grams : throw new FormatException("save: bad cargo"));
            // старый сейв событий не видел: они придут по одному после загрузки
            if (schema >= 8) d.MilestonesGiven = Get<long>(map, "milestonesGiven");
            if (schema >= 9)
            {
                AddIds(map, "lettersRead", d.LettersRead);
                AddIds(map, "room", d.Room);
                d.Ending = Get<string>(map, "ending");
            }
            Validate(d);
            return d;
        }

        static SheepRecord DecodeSheep(Dictionary<string, object> map, long schema)
        {
            var s = new SheepRecord(Get<string>(map, "id"));
            var name = Get<string>(map, "state");
            if (!Enum.GetNames(typeof(SheepState)).Contains(name)) throw new FormatException("save: bad sheep state");
            s.State = (SheepState)Enum.Parse(typeof(SheepState), name);
            s.Owner = Get<string>(map, "owner");
            s.RegrowMsLeft = Get<long>(map, "regrowMsLeft");
            s.GramsTaken = Get<long>(map, "gramsTaken");
            if (schema >= 5) s.Golden = Get<bool>(map, "golden");
            var wool = Get<List<object>>(map, "wool");
            if (wool.Count != 0 && wool.Count != s.Wool.Length) throw new FormatException("save: bad wool length");
            for (var i = 0; i < wool.Count; i++)
                s.Wool[i] = wool[i] is long w && w >= 0 && w <= SheepRecord.FullSegment ? (int)w : throw new FormatException("save: bad wool");
            return s;
        }

        static void AddIds(Dictionary<string, object> map, string key, SortedSet<string> target)
        {
            foreach (var id in Get<List<object>>(map, key)) target.Add(id as string ?? throw new FormatException("save: bad id in " + key));
        }

        static T Get<T>(Dictionary<string, object> map, string key) =>
            map.TryGetValue(key, out var v) && v is T t ? t : throw new FormatException("save: missing or wrong field " + key);

        static void Validate(SaveData d)
        {
            if (string.IsNullOrEmpty(d.BalanceVersion)) throw new FormatException("save: empty balanceVersion");
            if (d.Coins < 0 || d.FactGrams < 0 || d.CreditedGrams < 0) throw new FormatException("save: negative amount");
            if (d.SpeedLevel < 0 || d.WidthLevel < 0) throw new FormatException("save: bad upgrade level");
            if (d.GoldenSeen < 0 || d.DogName.Length > SaveData.DogNameMax) throw new FormatException("save: bad gold or dog");
            if (d.Sheep.Any(s => s.Golden && (s.State == SheepState.Growing || s.Owner == StationIds.Table))) throw new FormatException("save: golden sheep in a wrong place");
            if (d.Cargo.Any(x => x.Value < 1 || !CrewIds.CanCarry(x.Key))) throw new FormatException("save: bad cargo");
            if (d.Sheep.Any(s => s.Golden && CrewIds.IsCrew(s.Owner))) throw new FormatException("save: golden sheep with the crew");
            if (d.PlansCompleted < 0 || d.MilestonesGiven < 0 || d.MilestonesGiven > d.PlansCompleted + 1) throw new FormatException("save: bad plan");
            if (d.Room.Any(x => !RoomSteps.All.Contains(x)) || d.Room.Contains(RoomSteps.Units) && !d.Room.Contains(RoomSteps.Original)) throw new FormatException("save: bad room");
            if (d.Ending != "" && (!EndingIds.All.Contains(d.Ending) || d.Ending == EndingIds.Secret && !d.Room.Contains(RoomSteps.Units) || d.Ending == EndingIds.Positive && !d.Room.Contains(RoomSteps.Report))) throw new FormatException("save: bad ending");
            if ((d.Room.Count > 0 || d.Ending != "") && d.PlansCompleted < 1) throw new FormatException("save: room without plans");
            if (d.Upgrades.Any(x => x.Value < 1 || x.Key == UpgradeIds.ShearSpeed || x.Key == UpgradeIds.ShearWidth || !UpgradeIds.All.Contains(x.Key))) throw new FormatException("save: bad upgrades");
            if (d.Tools.Any(t => !ToolIds.All.Contains(t)) || !d.Tools.Contains(d.SelectedTool)) throw new FormatException("save: bad tools");
            if (d.BagGrams < 0 || d.Sheep.Any(s => s.GramsTaken < 0 || s.RegrowMsLeft < 0 || s.Id == "")) throw new FormatException("save: bad farm amount");
            if (d.Sheep.Select(s => s.Id).Distinct().Count() != d.Sheep.Count) throw new FormatException("save: duplicate sheep");
            if (d.Sheep.Any(s => (s.Owner != "") != (s.State == SheepState.Reserved || s.State == SheepState.InTransit || s.State == SheepState.OnStation)))
                throw new FormatException("save: bad sheep owner");
            if (d.Sheep.Where(s => s.Owner != "").GroupBy(s => s.Owner).Any(g => g.Count() > 1)) throw new FormatException("save: two sheep with one owner");
            if (d.CoinRemainderMilli < 0 || d.CoinRemainderMilli > 999) throw new FormatException("save: bad coin remainder");
        }
    }
}
