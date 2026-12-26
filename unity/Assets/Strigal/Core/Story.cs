using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

namespace Strigal.Core
{
    /// <summary>Финалы. Попадают в сейвы и галерею, поэтому не переименовываются.</summary>
    public static class EndingIds
    {
        public const string Positive = "positive", Neutral = "neutral", Negative = "negative", Stay = "stay", Secret = "secret";
        public static readonly IReadOnlyList<string> All = new[] { Positive, Neutral, Negative, Stay, Secret };
    }

    /// <summary>Что игрок уже сделал в помещении №7. Попадает в сейвы.</summary>
    public static class RoomSteps
    {
        public const string Report = "report", Original = "original", Units = "units";
        public static readonly IReadOnlyList<string> All = new[] { Report, Original, Units };
    }

    /// <summary>Станции помещения №7.</summary>
    public static class RoomIds
    {
        public const string Terminal = "room_terminal", Desk = "room_desk", Machine = "room_machine", Switch = "room_switch", Exit = "room_exit", Enter = "room_enter";
        public static readonly IReadOnlyList<string> All = new[] { Terminal, Desk, Machine, Switch, Exit, Enter };
    }

    /// <summary>То, что переживает новую игру: открытые финалы. Хранится отдельно от прохождения.</summary>
    public sealed class MetaData
    {
        public const int CurrentSchema = 1;
        public readonly SortedSet<string> Endings = new SortedSet<string>(StringComparer.Ordinal);
        /// <summary>Была ли собака в последнем законченном прохождении: от этого зависит подпись в эпилоге.</summary>
        public bool LastDog;

        public string Encode() => MiniJson.Write(new Dictionary<string, object>
        {
            ["schemaVersion"] = CurrentSchema,
            ["endings"] = Endings.Cast<object>().ToList(),
            ["lastDog"] = LastDog,
        });

        public static MetaData Decode(string json)
        {
            if (!(MiniJson.Parse(json) is Dictionary<string, object> map) || !map.TryGetValue("schemaVersion", out var v) || !(v is long schema) || schema < 1) throw new FormatException("meta: not a gallery");
            if (schema > CurrentSchema) throw new NewerSchemaException(schema);
            if (!map.TryGetValue("endings", out var list) || !(list is List<object> ids) || !map.TryGetValue("lastDog", out var dog) || !(dog is bool lastDog)) throw new FormatException("meta: missing field");
            var d = new MetaData { LastDog = lastDog };
            foreach (var id in ids) d.Endings.Add(id is string s && EndingIds.All.Contains(s) ? s : throw new FormatException("meta: unknown ending"));
            return d;
        }
    }

    /// <summary>Файл галереи strigal_meta.json с копией .bak. Нечитаемый файл не стирается, а переименовывается.</summary>
    public sealed class MetaStore
    {
        public string MainPath { get; }
        string BackupPath => MainPath + ".bak";
        public MetaStore(string directory) { MainPath = Path.Combine(directory, "strigal_meta.json"); }

        public MetaData Load() => Read(MainPath, out _) ?? Read(BackupPath, out _) ?? new MetaData();

        /// <returns>false, если на диске галерея более новой версии: её не трогаем.</returns>
        public bool Save(MetaData data)
        {
            Read(MainPath, out var newer);
            if (newer) return false;
            if (File.Exists(MainPath) && Read(MainPath, out _) == null) AtomicFile.MoveAside(MainPath);
            AtomicFile.Write(MainPath, data.Encode());
            return true;
        }

        static MetaData Read(string path, out bool newer)
        {
            newer = false;
            if (!File.Exists(path)) return null;
            try { return MetaData.Decode(File.ReadAllText(path)); }
            catch (NewerSchemaException) { newer = true; return null; }
            catch (FormatException) { return null; }
        }
    }

    /// <summary>Запись файла через *.tmp с заменой; прежняя версия остаётся в *.bak.</summary>
    public static class AtomicFile
    {
        public static void Write(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var temp = path + ".tmp";
            using (var f = new FileStream(temp, FileMode.Create, FileAccess.Write))
            {
                var bytes = new UTF8Encoding(false).GetBytes(text);
                f.Write(bytes, 0, bytes.Length);
                f.Flush(true);
            }
            if (!File.Exists(path)) { File.Move(temp, path); return; }
#if UNITY_WEBGL && !UNITY_EDITOR
            // Файлы Web живут в памяти страницы, в IndexedDB они уходят одной синхронизацией после записи.
            File.Copy(path, path + ".bak", true);
            File.Delete(path);
            File.Move(temp, path);
#else
            File.Replace(temp, path, path + ".bak");
#endif
        }

        public static void MoveAside(string path)
        {
            var n = 1;
            while (File.Exists(path + ".aside-" + n)) n++;
            File.Move(path, path + ".aside-" + n);
        }
    }
}
