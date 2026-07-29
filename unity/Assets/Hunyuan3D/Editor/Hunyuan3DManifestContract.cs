#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using UnityEngine;

namespace Hunyuan3D
{
    [Serializable]
    public sealed class Hunyuan3DAssetManifest
    {
        public string schema_version;
        public string asset_id;
        public int revision;
        public string category;
        public string stage;
        public Hunyuan3DSource source;
        public Hunyuan3DCoordinateSystem coordinate_system;
        public Hunyuan3DArtifact[] artifacts;
        public Hunyuan3DConsumerOverrides consumer_overrides;
    }

    [Serializable]
    public sealed class Hunyuan3DSource
    {
        public string prompt;
        public string[] reference_artifact_ids;
        public Hunyuan3DLooseObject[] models;
        public Hunyuan3DLooseObject[] licenses;
    }

    [Serializable]
    public sealed class Hunyuan3DLooseObject
    {
    }

    [Serializable]
    public sealed class Hunyuan3DCoordinateSystem
    {
        public string unit;
        public string forward;
        public string up;
    }

    [Serializable]
    public sealed class Hunyuan3DArtifact
    {
        public string id;
        public string kind;
        public string role;
        public string path;
        public string media_type;
        public string sha256;
    }

    [Serializable]
    public sealed class Hunyuan3DConsumerOverrides
    {
        public Hunyuan3DUnitySettings unity;
    }

    [Serializable]
    public sealed class Hunyuan3DUnitySettings
    {
        public string model_path;
        public string prefab_path;
        public string material_policy;
        public string collider;
        public string animator_controller_path;
    }

    internal static class Hunyuan3DManifestContract
    {
        private static readonly Regex AssetIdPattern = new Regex(
            "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$",
            RegexOptions.Compiled);

        private static readonly Regex Sha256Pattern = new Regex(
            "^[A-Fa-f0-9]{64}$",
            RegexOptions.Compiled);

        private static readonly HashSet<string> Axes = new HashSet<string>
        {
            "+X", "+Y", "+Z", "-X", "-Y", "-Z"
        };

        private static readonly HashSet<string> Categories = new HashSet<string>
        {
            "prop", "character", "environment", "vehicle", "unknown"
        };

        private static readonly HashSet<string> Stages = new HashSet<string>
        {
            "requested",
            "reference_images_generated",
            "shape_generated",
            "textured",
            "processed",
            "rigged",
            "game_imported",
            "qa_passed",
            "failed"
        };

        private static readonly HashSet<string> ArtifactKinds = new HashSet<string>
        {
            "image", "mesh", "texture", "manifest", "qa_report", "collider", "animation", "log", "other"
        };

        public static bool IsManifestPath(string assetPath)
        {
            return assetPath.StartsWith("Assets/Import/Manifests/", StringComparison.OrdinalIgnoreCase)
                && assetPath.EndsWith(".json", StringComparison.OrdinalIgnoreCase);
        }

        public static bool TryLoad(string absolutePath, out Hunyuan3DAssetManifest manifest, out List<string> errors)
        {
            manifest = null;
            errors = new List<string>();
            try
            {
                string json = File.ReadAllText(absolutePath);
                manifest = JsonUtility.FromJson<Hunyuan3DAssetManifest>(json);
            }
            catch (Exception exception)
            {
                errors.Add("JSONの読み込みに失敗しました: " + exception.Message);
                return false;
            }

            Validate(manifest, errors);
            return errors.Count == 0;
        }

        public static void Validate(Hunyuan3DAssetManifest manifest, List<string> errors)
        {
            if (manifest == null)
            {
                errors.Add("manifest が空です。");
                return;
            }

            if (manifest.schema_version != "1.0.0")
            {
                errors.Add("schema_version は 1.0.0 にしてください。");
            }
            if (string.IsNullOrEmpty(manifest.asset_id) || !AssetIdPattern.IsMatch(manifest.asset_id))
            {
                errors.Add("asset_id は英数字、.、_、- のみで128文字以内にしてください。");
            }
            if (manifest.revision < 1)
            {
                errors.Add("revision は1以上にしてください。");
            }
            if (!Categories.Contains(manifest.category))
            {
                errors.Add("category が不正です。");
            }
            if (!Stages.Contains(manifest.stage))
            {
                errors.Add("stage が不正です。");
            }

            if (manifest.coordinate_system == null)
            {
                errors.Add("coordinate_system がありません。");
            }
            else
            {
                if (manifest.coordinate_system.unit != "meter")
                {
                    errors.Add("coordinate_system.unit は meter にしてください。");
                }
                if (!Axes.Contains(manifest.coordinate_system.forward))
                {
                    errors.Add("coordinate_system.forward が不正です。");
                }
                if (!Axes.Contains(manifest.coordinate_system.up))
                {
                    errors.Add("coordinate_system.up が不正です。");
                }
            }

            if (manifest.artifacts == null)
            {
                errors.Add("artifacts がありません。");
            }
            else
            {
                for (int index = 0; index < manifest.artifacts.Length; index++)
                {
                    ValidateArtifact(manifest.artifacts[index], index, errors);
                }
            }

            ValidateUnityOverrides(manifest.consumer_overrides, errors);
        }

        private static void ValidateArtifact(Hunyuan3DArtifact artifact, int index, List<string> errors)
        {
            if (artifact == null)
            {
                errors.Add("artifacts[" + index + "] が空です。");
                return;
            }
            if (string.IsNullOrEmpty(artifact.id))
            {
                errors.Add("artifacts[" + index + "].id がありません。");
            }
            if (!ArtifactKinds.Contains(artifact.kind))
            {
                errors.Add("artifacts[" + index + "].kind が不正です。");
            }
            if (string.IsNullOrEmpty(artifact.role))
            {
                errors.Add("artifacts[" + index + "].role がありません。");
            }
            ValidateRelativePath(artifact.path, "artifacts[" + index + "].path", errors, null);
            if (!string.IsNullOrEmpty(artifact.sha256) && !Sha256Pattern.IsMatch(artifact.sha256))
            {
                errors.Add("artifacts[" + index + "].sha256 は64桁hexにしてください。");
            }
        }

        private static void ValidateUnityOverrides(
            Hunyuan3DConsumerOverrides overrides,
            List<string> errors)
        {
            if (overrides == null || overrides.unity == null)
            {
                errors.Add("consumer_overrides.unity がありません。");
                return;
            }

            Hunyuan3DUnitySettings unity = overrides.unity;
            ValidateAssetsPath(unity.model_path, "consumer_overrides.unity.model_path", errors);
            ValidateAssetsPath(unity.prefab_path, "consumer_overrides.unity.prefab_path", errors);
            if (unity.material_policy != "manifest_or_default"
                && unity.material_policy != "preserve"
                && unity.material_policy != "replace")
            {
                errors.Add("consumer_overrides.unity.material_policy が不正です。");
            }
            if (unity.collider != "none"
                && unity.collider != "box"
                && unity.collider != "mesh")
            {
                errors.Add("consumer_overrides.unity.collider は none / box / mesh のいずれかです。");
            }
            if (!string.IsNullOrEmpty(unity.animator_controller_path))
            {
                ValidateAssetsPath(
                    unity.animator_controller_path,
                    "consumer_overrides.unity.animator_controller_path",
                    errors);
            }
        }

        private static void ValidateAssetsPath(string value, string name, List<string> errors)
        {
            if (string.IsNullOrEmpty(value) || !value.StartsWith("Assets/", StringComparison.Ordinal))
            {
                errors.Add(name + " は Assets/ から始めてください。");
                return;
            }
            ValidateRelativePath(value, name, errors, null);
        }

        private static void ValidateRelativePath(string value, string name, List<string> errors, string suffix)
        {
            if (string.IsNullOrEmpty(value)
                || Path.IsPathRooted(value)
                || value.StartsWith("~", StringComparison.Ordinal)
                || value.StartsWith("\\\\", StringComparison.Ordinal)
                || value.Contains(".."))
            {
                errors.Add(name + " は相対パスで、.. を含めないでください。");
                return;
            }
            if (!string.IsNullOrEmpty(suffix)
                && !value.EndsWith(suffix, StringComparison.OrdinalIgnoreCase))
            {
                errors.Add(name + " は " + suffix + " で終わる必要があります。");
            }
        }
    }
}
#endif
