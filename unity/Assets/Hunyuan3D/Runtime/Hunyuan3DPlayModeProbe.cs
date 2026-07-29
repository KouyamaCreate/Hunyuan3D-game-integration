using UnityEngine;
using UnityEngine.SceneManagement;

namespace Hunyuan3D
{
    /// <summary>
    /// Minimal runtime signal used by PlayMode smoke verification.
    /// </summary>
    public static class Hunyuan3DPlayModeProbe
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void VerifyBootstrapScene()
        {
            Scene activeScene = SceneManager.GetActiveScene();
            Camera mainCamera = Object.FindObjectOfType<Camera>();
            if (!activeScene.IsValid())
            {
                Debug.LogError("[Hunyuan3D] PlayMode probe failed: active Scene is invalid.");
                return;
            }

            if (mainCamera == null)
            {
                Debug.LogError("[Hunyuan3D] PlayMode probe failed: no Camera exists in the active Scene.");
                return;
            }

            Debug.Log("[Hunyuan3D] PlayMode probe passed: " + activeScene.name + " / " + mainCamera.name);
        }
    }
}
