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
        versionCode = 2
        versionName = "0.1.1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
