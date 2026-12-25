using System;
using System.Collections.Generic;
using System.Linq;

namespace Strigal.Core
{
    public sealed class SaveData
    {
        public const int CurrentSchema = 1;
        public const string CurrentBalance = "m1-stub";

        public string BalanceVersion = CurrentBalance;
        public long Coins;
        /// <summary>Недоначисленная часть монеты, в тысячных (0…999): дробление партии не меняет доход.</summary>
        public long CoinRemainderMilli;
        public long FactGrams;
        public long CreditedGrams;
        /// <summary>ID точек, которыми игрок уже пользовался. Неизвестные ID сохраняются как есть.</summary>
        public readonly SortedSet<string> StationsUsed = new SortedSet<string>(StringComparer.Ordinal);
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
            return MiniJson.Write(new Dictionary<string, object>
            {
                ["schemaVersion"] = SaveData.CurrentSchema,
                ["balanceVersion"] = d.BalanceVersion,
                ["coins"] = d.Coins,
                ["coinRemainderMilli"] = d.CoinRemainderMilli,
                ["factGrams"] = d.FactGrams,
                ["creditedGrams"] = d.CreditedGrams,
                ["stationsUsed"] = d.StationsUsed.Cast<object>().ToList(),
            });
        }

        /// <exception cref="NewerSchemaException">Сейв из более новой версии игры.</exception>
        /// <exception cref="FormatException">Повреждён.</exception>
        public static SaveData Decode(string json)
        {
            if (!(MiniJson.Parse(json) is Dictionary<string, object> map)) throw new FormatException("save: not an object");
            var schema = Get<long>(map, "schemaVersion");
            if (schema > SaveData.CurrentSchema) throw new NewerSchemaException(schema);
            if (schema < 1) throw new FormatException("save: bad schemaVersion " + schema);
            var d = new SaveData
            {
                BalanceVersion = Get<string>(map, "balanceVersion"),
                Coins = Get<long>(map, "coins"),
                CoinRemainderMilli = Get<long>(map, "coinRemainderMilli"),
                FactGrams = Get<long>(map, "factGrams"),
                CreditedGrams = Get<long>(map, "creditedGrams"),
            };
            foreach (var id in Get<List<object>>(map, "stationsUsed"))
                d.StationsUsed.Add(id as string ?? throw new FormatException("save: bad station id"));
            Validate(d);
            return d;
        }

        static T Get<T>(Dictionary<string, object> map, string key) =>
            map.TryGetValue(key, out var v) && v is T t ? t : throw new FormatException("save: missing or wrong field " + key);

        static void Validate(SaveData d)
        {
            if (string.IsNullOrEmpty(d.BalanceVersion)) throw new FormatException("save: empty balanceVersion");
            if (d.Coins < 0 || d.FactGrams < 0 || d.CreditedGrams < 0) throw new FormatException("save: negative amount");
            if (d.CoinRemainderMilli < 0 || d.CoinRemainderMilli > 999) throw new FormatException("save: bad coin remainder");
        }
    }
}
