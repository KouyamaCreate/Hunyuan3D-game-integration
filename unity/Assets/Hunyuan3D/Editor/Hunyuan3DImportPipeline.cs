#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Hunyuan3D
{
    public static class Hunyuan3DImportPipeline
    {
        private const string ManifestFolder = "Assets/Import/Manifests";
        private const string DefaultMaterialFolder = "Assets/Generated/Materials";

        [MenuItem("Hunyuan3D/Rebuild Prefabs From Manifests")]
        public static void RebuildAll()
        {
            string absoluteManifestFolder = Path.Combine(Application.dataPath, "Import/Manifests");
            if (!Directory.Exists(absoluteManifestFolder))
            {
                Debug.Log("[Hunyuan3D] Manifest folder does not exist yet: " + ManifestFolder);
                return;
            }

            string[] manifestFiles = Directory.GetFiles(absoluteManifestFolder, "*.json", SearchOption.TopDirectoryOnly);
            int rebuilt = 0;
            int waiting = 0;
            for (int index = 0; index < manifestFiles.Length; index++)
            {
                string projectRelativePath = ToProjectRelativePath(manifestFiles[index]);
                BuildStatus status = RebuildOne(projectRelativePath);
                if (status == BuildStatus.Rebuilt)
                {
                    rebuilt++;
                }
                else if (status == BuildStatus.WaitingForModel)
                {
                    waiting++;
                }
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[Hunyuan3D] Import pipeline finished. Rebuilt: " + rebuilt + ", waiting: " + waiting);
        }

        public static BuildStatus RebuildOne(string manifestAssetPath)
        {
            string absoluteManifestPath = Path.Combine(
                ProjectRoot(), manifestAssetPath.Replace('/', Path.DirectorySeparatorChar));
            if (!File.Exists(absoluteManifestPath))
            {
                Debug.LogError("[Hunyuan3D] Manifest not found: " + manifestAssetPath);
                return BuildStatus.Invalid;
            }

            Hunyuan3DAssetManifest manifest;
            List<string> errors;
            if (!Hunyuan3DManifestContract.TryLoad(absoluteManifestPath, out manifest, out errors))
            {
                LogErrors(manifestAssetPath, errors);
                return BuildStatus.Invalid;
            }

            Hunyuan3DUnitySettings unity = manifest.consumer_overrides.unity;
            GameObject model = AssetDatabase.LoadAssetAtPath<GameObject>(unity.model_path);
            if (model == null)
            {
                Debug.LogWarning("[Hunyuan3D] Converted model is not staged yet; waiting: "
                    + unity.model_path);
                return BuildStatus.WaitingForModel;
            }

            EnsureFolderForAsset(unity.prefab_path);
            GameObject instance = UnityEngine.Object.Instantiate(model);
            instance.name = manifest.asset_id;
            try
            {
                ConfigureMaterials(instance, manifest);
                ConfigureCollider(instance, unity.collider);
                ConfigureAnimator(instance, unity.animator_controller_path);

                bool saved;
                PrefabUtility.SaveAsPrefabAsset(instance, unity.prefab_path, out saved);
                if (!saved)
                {
                    Debug.LogError("[Hunyuan3D] Prefab save failed: " + unity.prefab_path);
                    return BuildStatus.Invalid;
                }
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(instance);
            }

            Debug.Log("[Hunyuan3D] Prefab rebuilt: " + unity.prefab_path);
            return BuildStatus.Rebuilt;
        }

        private static void ConfigureMaterials(GameObject instance, Hunyuan3DAssetManifest manifest)
        {
            if (manifest.consumer_overrides.unity.material_policy == "preserve")
            {
                return;
            }

            Renderer[] renderers = instance.GetComponentsInChildren<Renderer>(true);
            bool replaceAll = manifest.consumer_overrides.unity.material_policy == "replace";
            for (int index = 0; index < renderers.Length; index++)
            {
                Renderer renderer = renderers[index];
                Material[] materials = renderer.sharedMaterials;
                bool hasMissingMaterial = materials.Length == 0;
                for (int materialIndex = 0; materialIndex < materials.Length; materialIndex++)
                {
                    if (materials[materialIndex] == null)
                    {
                        hasMissingMaterial = true;
                    }
                }

                if (!replaceAll && !hasMissingMaterial)
                {
                    continue;
                }

                Material defaultMaterial = GetOrCreateDefaultMaterial(manifest.asset_id);
                renderer.sharedMaterial = defaultMaterial;
            }
        }

        private static Material GetOrCreateDefaultMaterial(string assetId)
        {
            EnsureFolder(DefaultMaterialFolder);
            string materialPath = DefaultMaterialFolder + "/" + assetId + "_Default.mat";
            Material material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material != null)
            {
                return material;
            }

            Shader shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null)
            {
                shader = Shader.Find("Standard");
            }
            if (shader == null)
            {
                throw new InvalidOperationException("既定 Material の Shader が見つかりません。");
            }

            material = new Material(shader)
            {
                name = assetId + "_Default"
            };
            AssetDatabase.CreateAsset(material, materialPath);
            return material;
        }

        private static void ConfigureCollider(GameObject instance, string policy)
        {
            if (policy == "box")
            {
                if (instance.GetComponent<BoxCollider>() == null)
                {
                    instance.AddComponent<BoxCollider>();
                }
                return;
            }

            if (policy != "mesh")
            {
                return;
            }

            MeshFilter[] meshFilters = instance.GetComponentsInChildren<MeshFilter>(true);
            for (int index = 0; index < meshFilters.Length; index++)
            {
                MeshFilter filter = meshFilters[index];
                if (filter.sharedMesh == null || filter.GetComponent<MeshCollider>() != null)
                {
                    continue;
                }

                MeshCollider collider = filter.gameObject.AddComponent<MeshCollider>();
                collider.sharedMesh = filter.sharedMesh;
            }
        }

        private static void ConfigureAnimator(GameObject instance, string controllerPath)
        {
            if (string.IsNullOrEmpty(controllerPath))
            {
                return;
            }

            RuntimeAnimatorController controller =
                AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(controllerPath);
            if (controller == null)
            {
                Debug.LogWarning("[Hunyuan3D] Animator Controller is not staged: " + controllerPath);
                return;
            }

            Animator animator = instance.GetComponent<Animator>();
            if (animator == null)
            {
                animator = instance.AddComponent<Animator>();
            }
            animator.runtimeAnimatorController = controller;
        }

        private static void EnsureFolderForAsset(string assetPath)
        {
            int lastSlash = assetPath.LastIndexOf('/');
            if (lastSlash > 0)
            {
                EnsureFolder(assetPath.Substring(0, lastSlash));
            }
        }

        private static void EnsureFolder(string folderPath)
        {
            string[] parts = folderPath.Split('/');
            string current = parts[0];
            for (int index = 1; index < parts.Length; index++)
            {
                string next = current + "/" + parts[index];
                if (!AssetDatabase.IsValidFolder(next))
                {
                    AssetDatabase.CreateFolder(current, parts[index]);
                }
                current = next;
            }
        }

        private static string ProjectRoot()
        {
            return Directory.GetParent(Application.dataPath).FullName;
        }

        private static string ToProjectRelativePath(string absolutePath)
        {
            string projectRoot = ProjectRoot().TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string relative = absolutePath.Substring(projectRoot.Length + 1);
            return relative.Replace(Path.DirectorySeparatorChar, '/');
        }

        private static void LogErrors(string path, List<string> errors)
        {
            for (int index = 0; index < errors.Count; index++)
            {
                Debug.LogError("[Hunyuan3D] " + path + ": " + errors[index]);
            }
        }

        public enum BuildStatus
        {
            Rebuilt,
            WaitingForModel,
            Invalid
        }
    }
}
#endif
