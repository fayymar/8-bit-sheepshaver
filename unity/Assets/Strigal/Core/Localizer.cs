using System;
using System.Collections.Generic;

namespace Strigal.Core
{
    /// <summary>Таблицы «ключ → строка». Отсутствующий ключ виден на экране как [ключ].</summary>
    public sealed class Localizer
    {
        public static readonly IReadOnlyList<string> Languages = new[] { "ru", "en" };
        readonly Func<string, string> loadTable;
        Dictionary<string, string> table;
        public string Language { get; private set; }

        public Localizer(Func<string, string> loadTable, string language) { this.loadTable = loadTable; SetLanguage(language); }

        public void SetLanguage(string language)
        {
            if (!((IList<string>)Languages).Contains(language)) language = Languages[0];
            table = ParseTable(loadTable(language));
            Language = language;
        }

        public string this[string key] => table.TryGetValue(key, out var s) ? s : "[" + key + "]";
        public string Format(string key, params object[] args) => string.Format(this[key], args);

        public static Dictionary<string, string> ParseTable(string json)
        {
            var result = new Dictionary<string, string>();
            foreach (var kv in (Dictionary<string, object>)MiniJson.Parse(json)) result[kv.Key] = (string)kv.Value;
            return result;
        }
    }
}
