plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ukaab.voicelocal"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ukaab.voicelocal"
        minSdk = 26
        targetSdk = 33
        versionCode = 3
        versionName = "0.1.2"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
