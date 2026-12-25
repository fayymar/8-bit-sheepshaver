using System;
using System.IO;
using System.Text;

namespace Strigal.Core
{
    public enum SaveState
    {
        Missing, Ok,
        /// <summary>Основной файл пропал или повреждён, загружена копия .bak.</summary>
        Backup,
        Corrupt, Newer,
    }

    public readonly struct LoadResult
    {
        public readonly SaveState State;
        /// <summary>null, если загружать нечего или нельзя.</summary>
        public readonly SaveData Data;
        /// <summary>Файлы на диске нельзя перезаписать без решения игрока.</summary>
        public readonly bool Protected;
        public LoadResult(SaveState state, SaveData data, bool isProtected) { State = state; Data = data; Protected = isProtected; }
    }

    /// <summary>
    /// Один сейв: strigal_save.json, предыдущая версия *.bak. Запись идёт через *.tmp с заменой.
    /// Повреждённый и более новый файл не перезаписывается, пока игрок не отложит его через SetAside.
    /// </summary>
    public sealed class SaveService
    {
        readonly string dir;
        public string MainPath { get; }
        public string BackupPath => MainPath + ".bak";
        string TempPath => MainPath + ".tmp";

        public SaveService(string directory) { dir = directory; MainPath = Path.Combine(directory, "strigal_save.json"); }

        public LoadResult Load()
        {
            var main = Read(MainPath, out var data);
            if (main == SaveState.Ok) return new LoadResult(SaveState.Ok, data, Read(BackupPath, out _) == SaveState.Newer);
            if (main == SaveState.Newer) return new LoadResult(SaveState.Newer, null, true);
            var backup = Read(BackupPath, out data);
            if (backup == SaveState.Ok) return new LoadResult(SaveState.Backup, data, main == SaveState.Corrupt);
            if (backup == SaveState.Newer) return new LoadResult(SaveState.Newer, null, true);
            var corrupt = main == SaveState.Corrupt || backup == SaveState.Corrupt;
            return new LoadResult(corrupt ? SaveState.Corrupt : SaveState.Missing, null, corrupt);
        }

        /// <returns>false, если на диске лежит защищённый файл; он не тронут.</returns>
        public bool Save(SaveData data)
        {
            var json = SaveCodec.Encode(data);
            if (Load().Protected) return false;
            Directory.CreateDirectory(dir);
            using (var f = new FileStream(TempPath, FileMode.Create, FileAccess.Write))
            {
                var bytes = new UTF8Encoding(false).GetBytes(json);
                f.Write(bytes, 0, bytes.Length);
                f.Flush(true);
            }
            if (!File.Exists(MainPath)) File.Move(TempPath, MainPath);
            else Replace();
            return true;
        }

        void Replace()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            // Файлы Web живут в памяти страницы, в IndexedDB они уходят одной синхронизацией после записи.
            File.Copy(MainPath, BackupPath, true);
            File.Delete(MainPath);
            File.Move(TempPath, MainPath);
#else
            File.Replace(TempPath, MainPath, BackupPath);
#endif
        }

        /// <summary>Переименовывает нечитаемые файлы в *.aside-N. Ничего не удаляет; годная копия .bak остаётся на месте.</summary>
        public void SetAside()
        {
            foreach (var path in new[] { MainPath, BackupPath })
            {
                var state = Read(path, out _);
                if (state != SaveState.Corrupt && state != SaveState.Newer) continue;
                var n = 1;
                while (File.Exists(path + ".aside-" + n)) n++;
                File.Move(path, path + ".aside-" + n);
            }
        }

        static SaveState Read(string path, out SaveData data)
        {
            data = null;
            if (!File.Exists(path)) return SaveState.Missing;
            try { data = SaveCodec.Decode(File.ReadAllText(path)); return SaveState.Ok; }
            catch (NewerSchemaException) { return SaveState.Newer; }
            catch (FormatException) { return SaveState.Corrupt; }
        }
    }
}
