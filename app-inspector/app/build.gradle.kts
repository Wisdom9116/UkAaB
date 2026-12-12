plugins {
    id("com.android.application") version "8.11.1"
}

android {
    namespace = "com.ukaab.appinspector"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ukaab.appinspector"
        minSdk = 26
        targetSdk = 36
        versionCode = 13
        versionName = "1.8.2"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}
