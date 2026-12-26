plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Replace with your deployed Netlify PWA URL (do NOT append SECRET_SYNC_KEY).
val lifeOsPwaUrl = (project.findProperty("LIFEOS_PWA_URL") as String?)
    ?: "https://<your-site>.netlify.app"

android {
    namespace = "app.lifeos2027.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.lifeos2027.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "PWA_URL", "\"$lifeOsPwaUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // Capacitor WebView bridge (run `npm install && npx cap sync android` in android-companion/)
    if (findProject(":capacitor-android") != null) {
        implementation(project(":capacitor-android"))
    }

    // Core AndroidX
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.webkit:webkit:1.12.1")

    // Jetpack Glance (App Widgets + Material 3)
    implementation("androidx.glance:glance-appwidget:1.1.1")
    implementation("androidx.glance:glance-material3:1.1.1")

    // WorkManager for periodic 30–60 minute widget refresh & staleness checks
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
