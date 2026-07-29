#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Hunyuan3D
{
    public sealed class Hunyuan3DValidationResult
    {
        public readonly List<string> Errors = new List<string>();
        public readonly List<string> Warnings = new List<string>();
        public bool IsValid { get { return Errors.Count == 0; } }
    }

    public static class Hunyuan3DProjectValidator
    {
        public const string BootstrapScenePath = "Assets/Scenes/Bootstrap.unity";

        [MenuItem("Hunyuan3D/Validate Project")]
        public static void ValidateFromMenu()
        {
            Hunyuan3DValidationResult result = Validate(false);
            LogResult(result);
            if (!result.IsValid)
            {
                throw new InvalidOperationException("Hunyuan3D project validation failed.");
            }
        }

        public static Hunyuan3DValidationResult Validate(bool requireImportedModels)
        {
            Hunyuan3DValidationResult result = new Hunyuan3DValidationResult();
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(BootstrapScenePath) == null)
            {
                result.Errors.Add("Build Settings の最小 Scene がありません: " + BootstrapScenePath);
            }

            string manifestFolder = Path.Combine(Application.dataPath, "Import/Manifests");
            if (!Directory.Exists(manifestFolder))
            {
                result.Warnings.Add("Manifest folder がありません: Assets/Import/Manifests");
                return result;
            }

            string[] manifestFiles = Directory.GetFiles(manifestFolder, "*.json", SearchOption.TopDirectoryOnly);
            for (int index = 0; index < manifestFiles.Length; index++)
            {
                string relativePath = ToProjectRelativePath(manifestFiles[index]);
                Hunyuan3DAssetManifest manifest;
                List<string> errors;
                if (!Hunyuan3DManifestContract.TryLoad(manifestFiles[index], out manifest, out errors))
                {
                    for (int errorIndex = 0; errorIndex < errors.Count; errorIndex++)
                    {
                        result.Errors.Add(relativePath + ": " + errors[errorIndex]);
                    }
                    continue;
                }

                Hunyuan3DUnitySettings unity = manifest.consumer_overrides.unity;
                if (AssetDatabase.LoadAssetAtPath<GameObject>(unity.model_path) == null)
                {
                    string message = relativePath + ": converted model is not staged: " + unity.model_path;
                    if (requireImportedModels)
                    {
                        result.Errors.Add(message);
                    }
                    else
                    {
                        result.Warnings.Add(message);
                    }
                }
            }

            return result;
        }

        private static string ToProjectRelativePath(string absolutePath)
        {
            string projectRoot = Directory.GetParent(Application.dataPath).FullName
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            return absolutePath.Substring(projectRoot.Length + 1)
                .Replace(Path.DirectorySeparatorChar, '/');
        }

        private static void LogResult(Hunyuan3DValidationResult result)
        {
            for (int index = 0; index < result.Warnings.Count; index++)
            {
                Debug.LogWarning("[Hunyuan3D] " + result.Warnings[index]);
            }
            for (int index = 0; index < result.Errors.Count; index++)
            {
                Debug.LogError("[Hunyuan3D] " + result.Errors[index]);
            }

            Debug.Log("[Hunyuan3D] Project validation "
                + (result.IsValid ? "passed" : "failed")
                + ". errors=" + result.Errors.Count
                + ", warnings=" + result.Warnings.Count);
        }
    }
}
#endif
