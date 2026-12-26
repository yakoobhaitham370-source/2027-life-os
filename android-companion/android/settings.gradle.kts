pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "LifeOS2027"
include(":app")

// Attach Capacitor Android module after running `npm install` in android-companion/
val capacitorAndroidDir = file("../node_modules/@capacitor/android/capacitor")
if (capacitorAndroidDir.exists()) {
    include(":capacitor-android")
    project(":capacitor-android").projectDir = capacitorAndroidDir
}
