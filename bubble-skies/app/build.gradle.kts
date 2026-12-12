plugins {
    id("com.android.application") version "8.11.1"
}

android {
    namespace = "com.ukaab.bubbleskies"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ukaab.bubbleskies"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    sourceSets.getByName("main").assets.srcDir("../web")
}
